// รหัสแอดมินได้หลายรหัส คั่นด้วย , หรือ ; ใน ADMIN_MASTER_CODE
// เช่น ADMIN_MASTER_CODE=MARK-2026,KRUMAY-ADMIN  (ไม่สนตัวพิมพ์เล็ก/ใหญ่)
// ไม่ได้ตั้งเลย → ใช้ค่าเริ่มต้น KRUMAY-VIP999 (ควรตั้งเอง)
export function getAdminCodes() {
  const raw = process.env.ADMIN_MASTER_CODE || "KRUMAY-VIP999";
  const list = String(raw)
    .split(/[,;\n]/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s.length >= 4);
  return list.length ? list : ["KRUMAY-VIP999"];
}

export function isAdminCode(code) {
  const c = String(code || "").trim().toUpperCase();
  return !!c && getAdminCodes().includes(c);
}
