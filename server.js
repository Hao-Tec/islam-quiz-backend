import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";
import rateLimit from "express-rate-limit";

const app = express();
app.use(express.json({ limit: "1mb" }));

// ===== Rate Limiter =====
const submitLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10,
  message: { ok: false, error: "Too many requests, try again later" }
});
app.use("/submit", submitLimiter);

/**
 * ✅ CORS Setup (allowed frontend URLs)
 * Add your Netlify domain + localhost for testing
 */
const ALLOW_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:5500",
    "https://islamresearch.netlify.app"
];
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || ALLOW_ORIGINS.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    }
}));

/**
 * ✅ Load environment variables
 * These must be configured in Render dashboard
 */
const {
    SMTP_HOST,
    SMTP_PORT = 587,
    SMTP_USER,
    SMTP_PASS,
    TO_EMAIL,
    FROM_EMAIL,
    APP_NAME = "Islam Research – Quiz"
} = process.env;

// Warn if any are missing
if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !TO_EMAIL || !FROM_EMAIL) {
    console.warn("⚠️ Missing SMTP/EMAIL env vars. Emails may fail to send.");
}

/**
 * ✅ Setup Nodemailer transporter
 */
let transporter = null;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465, // true if using port 465
        auth: { user: SMTP_USER, pass: SMTP_PASS }
    });

    // Verify SMTP connection
    transporter.verify((err, success) => {
        if (err) {
            console.error("❌ SMTP connection failed:", err.message);
        } else {
            console.log("✅ SMTP verified with:");
            console.log("   Host:", SMTP_HOST);
            console.log("   Port:", SMTP_PORT);
            console.log("   User:", SMTP_USER);
            console.log("   From:", FROM_EMAIL);
            console.log("   To:", TO_EMAIL);
        }
    });
}

/**
 * ✅ Health check route
 */
app.get("/", (_req, res) => res.send("Backend is running ✅"));

/**
 * ✅ Quiz submission endpoint
 */
app.post("/submit", async (req, res) => {
    try {
        const payload = req.body || {};
        const {
            name,
            email,
            phone,
            score,
            total,
            totalTimeMs,
            perQuestion = [],
            startedAt,
            finishedAt,
            userAgent
        } = payload;

        const totalTime = msToClock(totalTimeMs);

        // Email subject
        const subject = `[${APP_NAME}] ${name || "User"} – ${score}/${total} (${totalTime})`;

        // Plain text email body
        const lines = [
            `Name: ${name || "-"}`,
            `Email: ${email || "-"}`,
            `Phone: ${phone || "-"}`,
            `Score: ${score}/${total}`,
            `Total time: ${totalTime}`,
            `Started: ${startedAt || "-"}`,
            `Finished: ${finishedAt || "-"}`,
            `User-Agent: ${userAgent || "-"}`,
            "",
            "Per-question breakdown:"
        ];
        perQuestion.forEach((d, i) => {
            lines.push(
                `Q${i + 1}: ${d.q}`,
                `  Correct: ${d.correct}`,
                `  Your answer: ${d.your || "(no answer)"}`,
                `  Time: ${msToClock(d.time)} • ${d.ok ? "Correct" : "Incorrect"}`,
                ""
            );
        });
        const text = lines.join("\n");

        // HTML version of email
        const html = `
      <h2>${APP_NAME} – Quiz result</h2>
      <p><strong>Name:</strong> ${escapeHtml(name || "-")}<br/>
         <strong>Email:</strong> ${escapeHtml(email || "-")}<br/>
         <strong>Phone:</strong> ${escapeHtml(phone || "-")}<br/>
         <strong>Score:</strong> ${score}/${total}<br/>
         <strong>Total time:</strong> ${totalTime}<br/>
         <strong>Started:</strong> ${escapeHtml(startedAt || "-")}<br/>
         <strong>Finished:</strong> ${escapeHtml(finishedAt || "-")}<br/>
         <strong>User-Agent:</strong> ${escapeHtml(userAgent || "-")}
      </p>
      <h3>Per-question breakdown</h3>
      ${perQuestion.map((d, i) => `
        <div style="margin:8px 0;padding:8px;border:1px solid #eee;border-radius:8px">
          <div><strong>Q${i + 1}</strong> – ${escapeHtml(d.q)}</div>
          <div>Correct: <strong>${escapeHtml(d.correct)}</strong></div>
          <div>Your answer: ${escapeHtml(d.your || "(no answer)")}</div>
          <div>Time: ${msToClock(d.time)} • 
            <strong style="color:${d.ok ? "#16a34a" : "#dc2626"}">${d.ok ? "Correct" : "Incorrect"}</strong>
          </div>
        </div>
      `).join("")}
    `;

        // Send email if transporter is configured
        if (transporter) {
            await transporter.sendMail({
                to: TO_EMAIL,
                from: FROM_EMAIL,
                subject,
                text,
                html
            });
        }

        res.json({ ok: true });
    } catch (err) {
        console.error("❌ Error in /submit:", err);
        res.status(500).json({ ok: false, error: "server_error" });
    }
});

/**
 * ✅ Utility functions
 */
function msToClock(ms = 0) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
function escapeHtml(s) {
    return String(s).replace(/[&<>'"]/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", "\"": "&quot;" }[c])
    );
}

/**
 * ✅ Start server
 */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅ Server running on port ${PORT}`);
    console.log("✅ Allowed origins:", ALLOW_ORIGINS);

});
