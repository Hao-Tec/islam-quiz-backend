import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";

const app = express();
app.use(express.json({ limit: "1mb" }));

// Allow multiple origins (localhost + Netlify)
const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({
    origin: (origin, cb) => {
        if (!origin || ALLOW_ORIGINS.includes(origin)) cb(null, true);
        else cb(new Error("Not allowed by CORS"));
    }
}));

// ENV variables
const {
    SMTP_HOST,
    SMTP_PORT = 587,
    SMTP_USER,
    SMTP_PASS,
    TO_EMAIL,     // Where results are sent (your friend’s email)
    FROM_EMAIL,   // Gmail account (with app password)
    APP_NAME = "Islam Research – Quiz"
} = process.env;

if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !TO_EMAIL || !FROM_EMAIL) {
    console.warn("⚠️ Missing SMTP/EMAIL env vars. Emails will be skipped.");
}

// Nodemailer transporter
let transporter = null;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS }
    });
}

// Health check
app.get("/", (_req, res) => res.send("OK"));

// Main submit route
app.post("/submit", async (req, res) => {
    try {
        const payload = req.body || {};
        const {
            name,
            phone,
            email,
            score,
            total,
            totalTimeMs,
            perQuestion = [],
            startedAt,
            finishedAt,
            userAgent
        } = payload;

        const totalTime = msToClock(totalTimeMs);

        // Subject line
        const subject = `[${APP_NAME}] ${name || "User"} scored ${score}/${total} (${totalTime})`;

        // Plain text email
        const lines = [
            `Name: ${name || "-"}`,
            `Phone: ${phone || "-"}`,
            `Email: ${email || "-"}`,
            "",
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
                `  Your answer: ${d.your}`,
                `  Time: ${msToClock(d.time)} • ${d.ok ? "Correct" : "Incorrect"}`,
                ""
            );
        });
        const text = lines.join("\n");

        // HTML email
        const html = `
          <h2>${APP_NAME} – Quiz Result</h2>
          <p>
            <strong>Name:</strong> ${escapeHtml(name || "-")}<br/>
            <strong>Phone:</strong> ${escapeHtml(phone || "-")}<br/>
            <strong>Email:</strong> ${escapeHtml(email || "-")}
          </p>
          <p>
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
                  <strong style="color:${d.ok ? "#16a34a" : "#dc2626"}">
                      ${d.ok ? "Correct" : "Incorrect"}
                  </strong>
              </div>
            </div>
          `).join("")}
        `;

        // Send email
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
        console.error(err);
        res.status(500).json({ ok: false, error: "server_error" });
    }
});

// Helpers
function msToClock(ms = 0) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
function escapeHtml(s) {
    return String(s).replace(/[&<>'\"]/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", "\"": "&quot;" }[c])
    );
}

// Server start
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅ Server on :${PORT}`);
    console.log(`✅ Allowed origins:`, ALLOW_ORIGINS);
});
