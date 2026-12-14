// Vercel Serverless Password Gate Verifier (No plaintext password stored in source)
const crypto = require("crypto");

const SALT = "mm_book_quiz_salt_2026:";
// Precomputed SHA-256 of SALT + access password
const DEFAULT_HASH = "57d8b7a4f27541cff8f102b4ee3ca3a4533031c778305fc2b211d917c3fe5598";

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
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

    const input = String((body && body.password) || "").trim();
    if (!input || input.length > 128) {
      return res.status(401).json({ ok: false, error: "รหัสผ่านไม่ถูกต้อง" });
    }

    const envPassword = process.env.APP_ACCESS_PASSWORD;
    const expectedHash = envPassword ? sha256Hex(SALT + envPassword.trim()) : DEFAULT_HASH;
    const inputHash = sha256Hex(SALT + input);

    if (safeEqualHex(inputHash, expectedHash)) {
      return res.status(200).json({ ok: true, token: expectedHash.slice(0, 16) });
    }

    return res.status(401).json({ ok: false, error: "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" });
  } catch {
    return res.status(500).json({ ok: false, error: "ไม่สามารถตรวจสอบรหัสผ่านได้" });
  }
};
