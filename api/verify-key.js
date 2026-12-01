// 🔑 ตรวจสอบคีย์ Gemini + เช็กสถานะ Free vs Paid อัตโนมัติให้นักเรียนเห็นป้ายชัดเจน!
import { verifyUniversalGeminiKey } from "./_lib/gemini-universal.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const rawKey = body.studentApiKey || "";

    const result = await verifyUniversalGeminiKey(rawKey);
    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        error: result.error,
      });
    }

    return res.status(200).json({
      ok: true,
      cleanedKey: result.cleanedKey,
      provider: result.provider,
      keyTier: result.keyTier || "free",
      keyTierLabel: result.keyTierLabel || "Free (ฟรี 0 บาท)",
    });
  } catch {
    return res.status(500).json({
      ok: false,
      error: "ไม่สามารถเชื่อมต่อตรวจสอบคีย์ได้ กรุณาลองใหม่อีกครั้งค่ะ",
    });
  }
}
