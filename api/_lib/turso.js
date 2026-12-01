// 🗄️ ตัวช่วยเรียกฐานข้อมูล Turso (ฟรี) ผ่าน HTTP — ใช้ร่วมกันทั้งระบบประวัติแชทและระบบล็อก 1 เครื่อง
// ตั้งค่าใน Vercel: TURSO_DATABASE_URL, TURSO_AUTH_TOKEN (และทางเลือก HISTORY_SECRET)
import crypto from "node:crypto";

// แปลงรหัสนักเรียนเป็นค่าแฮช (HMAC) ก่อนเก็บลงฐานข้อมูล ถ้าข้อมูลรั่วก็เอารหัสไปล็อกอินไม่ได้
export function codeKey(code) {
  const secret =
    process.env.HISTORY_SECRET ||
    process.env.SESSION_SECRET ||
    "krumay-history-default-secret";
  return crypto
    .createHmac("sha256", secret)
    .update(String(code || "").trim().toUpperCase())
    .digest("hex");
}

export function getTurso() {
  let url = (process.env.TURSO_DATABASE_URL || "").trim();
  const token = (process.env.TURSO_AUTH_TOKEN || "").trim();
  if (!url || !token) return null;
  url = url.replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
  return { url, token };
}

export const T = (v) => ({ type: "text", value: String(v ?? "") });
export const I = (n) => ({ type: "integer", value: String(Math.trunc(Number(n) || 0)) });

function cellValue(c) {
  if (!c || c.type === "null") return null;
  if (c.type === "integer") return Number(c.value);
  if (c.type === "float") return Number(c.value);
  return c.value;
}

// ส่งหลายคำสั่งในคำขอเดียว (ถ้า atomic=true ห่อด้วย BEGIN/COMMIT) แล้วคืนผลแต่ละคำสั่งเป็น array ของ object
export async function sql(statements, { atomic = false, timeoutMs = 15000 } = {}) {
  const cfg = getTurso();
  if (!cfg) throw Object.assign(new Error("NO_DB"), { code: "NO_DB" });

  const list = atomic
    ? [{ sql: "BEGIN" }, ...statements, { sql: "COMMIT" }]
    : statements;
  const requests = list.map((s) => ({
    type: "execute",
    stmt: { sql: s.sql, args: s.args || [] },
  }));
  requests.push({ type: "close" });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let resp;
  try {
    resp = await fetch(`${cfg.url}/v2/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requests }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!resp.ok) {
    throw new Error(`DB_HTTP_${resp.status}`);
  }
  const data = await resp.json();
  const out = [];
  (data.results || []).forEach((r, idx) => {
    if (r.type === "error") {
      throw new Error(`DB_ERROR: ${r.error?.message || "unknown"}`);
    }
    if (idx >= list.length) return; // ข้ามผลของ close
    const result = r.response?.result;
    const cols = (result?.cols || []).map((c) => c.name);
    const rows = (result?.rows || []).map((row) => {
      const obj = {};
      row.forEach((cell, i) => {
        obj[cols[i]] = cellValue(cell);
      });
      return obj;
    });
    out.push({ rows, affected: result?.affected_row_count || 0 });
  });
  return atomic ? out.slice(1, out.length - 1) : out;
}

