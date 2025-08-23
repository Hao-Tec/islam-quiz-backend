import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";

const app = express();
app.use(express.json({ limit: "1mb" }));


const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || "*";
app.use(cors({ origin: ALLOW_ORIGIN }));

const {
    SMTP_HOST,
    SMTP_PORT = 587,
    SMTP_USER,
    SMTP_PASS,
    TO_EMAIL,          // your friend's inbox
    FROM_EMAIL,        // from address (often same as SMTP_USER)
    APP_NAME = "Islam Research – Quiz"
} = process.env;

if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !TO_EMAIL || !FROM_EMAIL) {
    console.warn("⚠️ Missing SMTP/EMAIL env vars. Emails will be skipped.");
}

let transporter = null;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS }
    });
}

app.get("/", (_req, res) => res.send("OK"));

app.post("/submit", async (req, res) => {
    try {
        const payload = req.body || {};
        const {
            score,
            total,
            totalTimeMs,
            perQuestion = [],
            startedAt,
            finishedAt,
            userAgent
        } = payload;

        const totalTime = msToClock(totalTimeMs);

        // Build simple text + HTML
        const subject = `[${APP_NAME}] Quiz result: ${score}/${total} (${totalTime})`;
        const lines = [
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

        const html = `
      <h2>${APP_NAME} – Quiz result</h2>
      <p><strong>Score:</strong> ${score}/${total}<br/>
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
          <div>Time: ${msToClock(d.time)} • <strong style="color:${d.ok ? "#16a34a" : "#dc2626"}">${d.ok ? "Correct" : "Incorrect"}</strong></div>
        </div>
      `).join("")}
    `;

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Server on :${PORT}`));
