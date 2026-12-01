import { verifySessionRequest, buildLogoutCookie } from "./_lib/auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const check = await verifySessionRequest(req);
  const hasServerFallbackKey = Boolean((process.env.GEMINI_API_KEY || "").trim());

  // หากถูกเตะออกเพราะล็อกอินซ้อนเครื่องอื่น หรือรหัสถูกระงับ ให้ล้างคุกกี้เดิมทิ้งทันที
  if (!check.valid && (check.reason === "KICKED_NEW_DEVICE" || check.reason === "CODE_SUSPENDED")) {
    res.setHeader("Set-Cookie", buildLogoutCookie(req));
  }

  return res.status(200).json({
    authenticated: check.valid,
    studentName: check.valid ? check.studentName : null,
    cohort: check.valid ? check.cohort : null,
    code: check.valid ? check.code : null,
    reason: check.valid ? null : check.reason,
    message: check.valid ? null : check.message || null,
    requiresStudentKey: !hasServerFallbackKey,
  });
}
