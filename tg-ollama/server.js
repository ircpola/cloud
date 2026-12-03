const express = require("express");
const crypto = require("crypto");
const { Readable } = require("stream");
const path = require("path");

// Muat .env (tanpa dependency tambahan)
try {
  require("fs").readFileSync(path.join(__dirname, ".env"), "utf8")
    .split("\n").forEach((l) => {
      const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !l.trim().startsWith("#") && !(m[1] in process.env)) process.env[m[1]] = m[2];
    });
} catch {}

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const ALLOWED = (process.env.ALLOWED_USER_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const PORT = process.env.PORT || 3000;
const DEV = process.env.DEV_MODE === "1";

function validInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calc = crypto.createHmac("sha256", secret).update(dataCheck).digest("hex");
  const a = Buffer.from(calc), b = Buffer.from(hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const age = Date.now() / 1000 - Number(params.get("auth_date") || 0);
  if (age > 86400) return null; // lebih 24 jam = tolak
  try { return JSON.parse(params.get("user")); } catch { return null; }
}

function auth(req, res, next) {
  if (DEV) return next();
  const h = req.headers.authorization || "";
  const user = h.startsWith("tma ") ? validInitData(h.slice(4)) : null;
  if (!user) return res.status(401).json({ error: "Tak sah. Buka melalui Telegram." });
  if (ALLOWED.length && !ALLOWED.includes(String(user.id)))
    return res.status(403).json({ error: "Awak tiada akses." });
  next();
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/models", auth, async (_req, res) => {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`);
    const j = await r.json();
    res.json({ models: (j.models || []).map((m) => m.name) });
  } catch (e) {
    res.status(502).json({ error: "Tak dapat sambung ke Ollama: " + e.message });
  }
});

app.post("/api/chat", auth, async (req, res) => {
  const { model, messages } = req.body || {};
  if (!model || !Array.isArray(messages)) return res.status(400).json({ error: "Input tak lengkap" });
  const ctrl = new AbortController();
  res.on("close", () => ctrl.abort()); // kalau user tutup, hentikan penjanaan
  try {
    const r = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, stream: true }),
      signal: ctrl.signal,
    });
    if (!r.ok) return res.status(r.status).json({ error: await r.text() });
    res.setHeader("Content-Type", "application/x-ndjson");
    Readable.fromWeb(r.body).pipe(res);
  } catch (e) {
    if (!res.headersSent) res.status(502).json({ error: e.message });
    else res.end();
  }
});

app.listen(PORT, () => console.log(`Jalan di port ${PORT}`));
