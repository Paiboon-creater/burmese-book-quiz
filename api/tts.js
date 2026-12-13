// Cached Burmese (Myanmar) Text-to-Speech API Proxy for Vercel
const MYANMAR_REGEX = /[\u1000-\u109F]/;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const rawText = typeof req.query.text === "string" ? req.query.text.trim() : "";
  if (!rawText || rawText.length > 160 || !MYANMAR_REGEX.test(rawText)) {
    return res.status(400).json({ error: "Invalid Burmese text" });
  }

  const endpoints = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=my&q=${encodeURIComponent(rawText)}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=my&q=${encodeURIComponent(rawText)}`,
  ];

  for (const url of endpoints) {
    try {
      const upstream = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Referer: "https://translate.google.com/",
        },
      });
      if (!upstream.ok) continue;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 100) continue;

      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Content-Length", String(buf.length));
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=2592000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.status(200).send(buf);
    } catch {}
  }

  return res.status(502).json({ error: "TTS service temporarily unavailable" });
};
