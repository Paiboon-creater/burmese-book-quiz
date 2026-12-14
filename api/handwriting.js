// Vercel Serverless Proxy for Myanmar Handwriting Recognition (Google Input Tools my-t-i0-handwrit)
// Converts touch/stylus strokes into Myanmar Unicode text candidates (Free, zero API keys)

const MYANMAR_RE = /[\u1000-\u109F]/;

function sanitizeInk(rawInk) {
  if (!Array.isArray(rawInk) || rawInk.length === 0 || rawInk.length > 80) {
    return null;
  }
  const cleaned = [];
  for (const stroke of rawInk) {
    if (!Array.isArray(stroke) || stroke.length < 2) continue;
    const xs = Array.isArray(stroke[0]) ? stroke[0] : [];
    const ys = Array.isArray(stroke[1]) ? stroke[1] : [];
    const ts = Array.isArray(stroke[2]) ? stroke[2] : [];
    const len = Math.min(xs.length, ys.length, 400);
    if (len === 0) continue;
    const cXs = [];
    const cYs = [];
    const cTs = [];
    for (let i = 0; i < len; i++) {
      const x = Math.round(Number(xs[i]));
      const y = Math.round(Number(ys[i]));
      if (Number.isFinite(x) && Number.isFinite(y)) {
        cXs.push(x);
        cYs.push(y);
        if (ts.length === len && Number.isFinite(Number(ts[i]))) {
          cTs.push(Math.max(0, Math.round(Number(ts[i]))));
        }
      }
    }
    if (cXs.length > 0) {
      cleaned.push([cXs, cYs, cTs]);
    }
  }
  return cleaned.length > 0 ? cleaned : null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const ink = sanitizeInk(body && body.ink);
    if (!ink) {
      return res.status(400).json({ ok: false, error: "กรุณาเขียนตัวอักษรพม่าลงบนกระดานก่อนครับ" });
    }

    const width = Math.max(120, Math.min(1600, Math.round(Number(body && body.width) || 340)));
    const height = Math.max(100, Math.min(1000, Math.round(Number(body && body.height) || 220)));

    const payload = {
      options: "enable_pre_space",
      requests: [
        {
          writing_guide: {
            writing_area_width: width,
            writing_area_height: height,
          },
          ink,
          language: "my",
        },
      ],
    };

    const upstream = await fetch(
      "https://inputtools.google.com/request?itc=my-t-i0-handwrit&app=mobilesearch",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0",
        },
        body: JSON.stringify(payload),
      }
    );

    if (!upstream.ok) {
      return res.status(502).json({ ok: false, error: "บริการอ่านลายมือไม่ตอบสนองชั่วคราว" });
    }

    const data = await upstream.json();
    const rawList =
      Array.isArray(data) &&
      data[0] === "SUCCESS" &&
      Array.isArray(data[1]) &&
      Array.isArray(data[1][0]) &&
      Array.isArray(data[1][0][1])
        ? data[1][0][1]
        : [];

    // Prioritize Myanmar Unicode candidates first & normalize Myanmar zero ၀ -> ဝ when needed
    const myanmarOnly = [];
    const fallbackOther = [];
    const seen = new Set();

    for (const item of rawList) {
      const text = String(item || "").trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      if (MYANMAR_RE.test(text)) {
        myanmarOnly.push(text);
      } else {
        fallbackOther.push(text);
      }
    }

    const candidates = myanmarOnly.length > 0 ? myanmarOnly.slice(0, 8) : fallbackOther.slice(0, 5);

    return res.status(200).json({
      ok: true,
      candidates,
      best: candidates[0] || "",
    });
  } catch {
    return res.status(500).json({ ok: false, error: "ไม่สามารถแปลงลายมือได้ในขณะนี้" });
  }
};
