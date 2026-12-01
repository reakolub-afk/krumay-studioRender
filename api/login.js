import {
  verifyStudentAccessCode,
  issueSingleDeviceSessionToken,
  buildSessionCookie,
} from "./_lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    await new Promise((r) => setTimeout(r, 150));

    const inputCode = (body.password || body.accessCode || "").trim();
    const clientDeviceId = (body.deviceId || "").trim();
    const check = await verifyStudentAccessCode(inputCode);

    if (!check.valid) {
      return res.status(401).json({
        ok: false,
        error:
          check.message ||
          "รหัสเข้าใช้งานไม่ถูกต้อง กรุณาตรวจสอบรหัสส่วนตัวที่ได้รับจากครูเมย์อีกครั้งนะคะ",
      });
    }

    // สร้าง Session ID ใหม่ผูกกับเวลาและรหัสเบราว์เซอร์เครื่องนี้ทันที (ย้ายสิทธิ์ลื่นไหล + เตะเฉพาะเครื่องเก่าที่เปิดค้างไว้!)
    const { token } = await issueSingleDeviceSessionToken(check, req, clientDeviceId);
    res.setHeader("Set-Cookie", buildSessionCookie(token, req));
    return res.status(200).json({
      ok: true,
      studentName: check.studentName,
      cohort: check.cohort,
      code: check.code,
    });
  } catch {
    return res.status(500).json({ ok: false, error: "เกิดข้อผิดพลาดในการเข้าสู่ระบบ" });
  }
}
