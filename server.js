import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import nodemailer from "nodemailer";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));

const ORIGINS_RAW = process.env.ALLOW_ORIGINS || process.env.ALLOW_ORIGIN || "";
const STAR = ORIGINS_RAW.trim() === "*" ? "*" : null;
const allowedOrigins = STAR
  ? ["*"]
  : ORIGINS_RAW.split(",").map(s => s.trim()).filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    if (STAR === "*") return callback(null, true);
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Not allowed by CORS"));
  }
}));

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,            
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/submit", limiter);

// --- Email config ---
const {
  SMTP_HOST,
  SMTP_PORT = 587,
  SMTP_USER,
  SMTP_PASS,
  TO_EMAIL,
  FROM_EMAIL,
  APP_NAME = "Islam Research – Quiz"
} = process.env;

let transporter = null;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS }
  });

  transporter.verify().then(
    () => console.log("✅ SMTP verified"),
    (err) => console.warn("⚠️ SMTP verify failed:", err?.message)
  );
} else {
  console.warn("⚠️ Missing SMTP/EMAIL env vars. Emails will be skipped.");
}

// --- Helpers ---
function msToClock(ms = 0) {
  const s = Math.floor((Number(ms) || 0) / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>'"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", "\"": "&quot;" }[c])
  );
}
function isString(x) { return typeof x === "string"; }
function isNumberLike(x) { return typeof x === "number" || (isString(x) && x.trim() && !isNaN(Number(x))); }

// --- Routes ---
app.get("/", (_req, res) => res.send("OK"));
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/submit", async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const {
      score,
      total,
      totalTimeMs,
      perQuestion = [],
      startedAt,
      finishedAt,
      userAgent
    } = body;

    // Minimal validation
    if (!isNumberLike(score) || !isNumberLike(total)) {
      return res.status(400).json({ ok: false, error: "invalid_score_total" });
    }
    const safePQ = Array.isArray(perQuestion) ? perQuestion.slice(0, 100) : [];
    // Normalize entries
    const normalized = safePQ.map((d, i) => ({
      idx: i + 1,
      q: isString(d?.q) ? d.q : "",
      correct: isString(d?.correct) ? d.correct : "",
      your: isString(d?.your) ? d.your : "(no answer)",
      time: Number(d?.time) || 0,
      ok: Boolean(d?.ok)
    }));

    const totalTime = msToClock(totalTimeMs);
    const subject = `[${APP_NAME}] Quiz result: ${score}/${total} (${totalTime})`;

    const textLines = [
      `Score: ${score}/${total}`,
      `Total time: ${totalTime}`,
      `Started: ${startedAt || "-"}`,
      `Finished: ${finishedAt || "-"}`,
      `User-Agent: ${userAgent || "-"}`,
      "",
      "Per-question breakdown:"
    ];
    normalized.forEach(d => {
      textLines.push(
        `Q${d.idx}: ${d.q}`,
        `  Correct: ${d.correct}`,
        `  Your answer: ${d.your}`,
        `  Time: ${msToClock(d.time)} • ${d.ok ? "Correct" : "Incorrect"}`,
        ""
      );
    });
    const text = textLines.join("\n");

    const html = `
      <h2>${escapeHtml(APP_NAME)} – Quiz result</h2>
      <p><strong>Score:</strong> ${escapeHtml(String(score))}/${escapeHtml(String(total))}<br/>
         <strong>Total time:</strong> ${escapeHtml(totalTime)}<br/>
         <strong>Started:</strong> ${escapeHtml(startedAt || "-")}<br/>
         <strong>Finished:</strong> ${escapeHtml(finishedAt || "-")}<br/>
         <strong>User-Agent:</strong> ${escapeHtml(userAgent || "-")}
      </p>
      <h3>Per-question breakdown</h3>
      ${normalized.map(d => `
        <div style="margin:8px 0;padding:8px;border:1px solid #eee;border-radius:8px">
          <div><strong>Q${d.idx}</strong> – ${escapeHtml(d.q)}</div>
          <div>Correct: <strong>${escapeHtml(d.correct)}</strong></div>
          <div>Your answer: ${escapeHtml(d.your)}</div>
          <div>Time: ${escapeHtml(msToClock(d.time))} •
            <strong style="color:${d.ok ? "#16a34a" : "#dc2626"}">${d.ok ? "Correct" : "Incorrect"}</strong>
          </div>
        </div>
      `).join("")}
    `;

    let emailed = false;
    if (transporter && TO_EMAIL && FROM_EMAIL) {
      await transporter.sendMail({
        to: TO_EMAIL,
        from: FROM_EMAIL,
        subject,
        text,
        html
      });
      emailed = true;
    } else {
      console.warn("⚠️ Email not sent: transporter or TO/FROM missing");
    }

    return res.json({ ok: true, emailed });
  } catch (err) {
    return next(err);
  }
});

// Global error handler (including CORS errors)
app.use((err, _req, res, _next) => {
  const isCors = /CORS/i.test(String(err?.message || ""));
  if (isCors) return res.status(403).json({ ok: false, error: "cors_denied" });
  console.error("Server error:", err);
  res.status(500).json({ ok: false, error: "server_error" });
});

// --- Start ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Server on :${PORT}`);
  if (STAR === "*") {
    console.log("⚠️ CORS: allowing ALL origins (*) – use ALLOW_ORIGINS for stricter security.");
  } else {
    console.log("✅ Allowed origins:", allowedOrigins);
  }
});
