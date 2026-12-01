// 🗂️ ประวัติแชทย้อนหลัง (ซิงก์ข้ามอุปกรณ์ตามรหัสนักเรียน) — เก็บเฉพาะข้อความ ไม่เก็บรูป
// ฐานข้อมูล: Turso (ฟรี) เรียกผ่าน HTTP โดยตรง ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
// ตั้งค่าใน Vercel: TURSO_DATABASE_URL, TURSO_AUTH_TOKEN (และทางเลือก HISTORY_SECRET)
import { verifySessionRequest } from "./_lib/auth.js";
import { sql, T, I, getTurso, codeKey } from "./_lib/turso.js";

// ---------------- ลิมิต (ปรับได้ตรงนี้) ----------------
const KEEP_UNPINNED = 25; // เก็บแชทที่ไม่ปักหมุดล่าสุดได้สูงสุดกี่รายการ
const MAX_PINNED = 5; // ปักหมุดได้สูงสุด
const MAX_MSGS_PER_CONV = 60; // ข้อความต่อ 1 แชท
const MAX_CHARS_PER_MSG = 30000; // ตัวอักษรต่อข้อความ
const MAX_BYTES_PER_CONV = 400 * 1024; // ขนาดรวมต่อ 1 แชท
const MAX_TITLE = 80;
const LIST_LIMIT = 80;

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  await sql([
    {
      sql: `CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, skill_id TEXT NOT NULL,
        title TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
        msg_count INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
    },
    {
      sql: `CREATE INDEX IF NOT EXISTS idx_conv_owner
            ON conversations (owner, pinned DESC, updated_at DESC)`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS messages (
        id TEXT NOT NULL, conversation_id TEXT NOT NULL, seq INTEGER NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user','model')),
        text TEXT NOT NULL, image_count INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL,
        PRIMARY KEY (conversation_id, id))`,
    },
    {
      sql: `CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages (conversation_id, seq)`,
    },
  ]);
  schemaReady = true;
}

// ---------------- helpers ----------------
const ownerHash = codeKey; // ค่าแฮชของรหัสนักเรียน (ไม่เก็บรหัสจริงในฐานข้อมูล)

function cleanId(v) {
  const s = String(v || "").trim();
  return /^[A-Za-z0-9_-]{6,64}$/.test(s) ? s : "";
}

// id ข้อความ (ไม่ซ้ำเฉพาะภายในแชทเดียว) ยอมสั้นได้
function cleanMsgId(v) {
  const s = String(v || "").trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}

// ตัดรูป base64 ออกเสมอ (ด่านที่สอง) แล้วจำกัดความยาว
function cleanText(v) {
  let s = String(v ?? "");
  s = s.replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/g, "[รูปภาพถูกตัดออก]");
  if (s.length > MAX_CHARS_PER_MSG) s = s.slice(0, MAX_CHARS_PER_MSG) + "\n…(ตัดข้อความที่ยาวเกินลิมิต)";
  return s;
}

function byteLen(s) {
  return Buffer.byteLength(s, "utf8");
}

function fail(res, status, code, message) {
  return res.status(status).json({ ok: false, code, error: message });
}

async function ownsConversation(owner, id) {
  const [r] = await sql([
    {
      sql: "SELECT id, owner, pinned, msg_count, bytes FROM conversations WHERE id = ?",
      args: [T(id)],
    },
  ]);
  const row = r.rows[0];
  if (!row) return { exists: false };
  if (row.owner !== owner) return { exists: true, mine: false };
  return { exists: true, mine: true, row };
}

// ---------------- handler ----------------
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return fail(res, 405, "METHOD", "Method not allowed");

  // 1) ต้องล็อกอินอยู่ — ใช้รหัสจากคุกกี้ที่เซ็นแล้วเท่านั้น ไม่เชื่อรหัสที่หน้าเว็บส่งมา
  const session = await verifySessionRequest(req);
  if (!session.valid) return fail(res, 401, "UNAUTH", "กรุณาเข้าสู่ระบบใหม่อีกครั้งค่ะ");

  if (!getTurso()) {
    return res.status(200).json({
      ok: false,
      disabled: true,
      code: "NO_DB",
      error: "ยังไม่ได้เปิดระบบประวัติแชท (ยังไม่ได้ตั้งค่าฐานข้อมูล)",
    });
  }

  let body = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  } catch {
    return fail(res, 400, "BAD_JSON", "ข้อมูลไม่ถูกต้อง");
  }

  const owner = ownerHash(session.code);
  const op = String(body.op || "");

  try {
    await ensureSchema();

    // ---------- list ----------
    if (op === "list") {
      const [r] = await sql([
        {
          sql: `SELECT id, skill_id, title, pinned, msg_count, updated_at
                FROM conversations WHERE owner = ?
                ORDER BY pinned DESC, updated_at DESC LIMIT ${LIST_LIMIT}`,
          args: [T(owner)],
        },
      ]);
      return res.status(200).json({
        ok: true,
        limits: { keep: KEEP_UNPINNED, maxPinned: MAX_PINNED },
        conversations: r.rows.map((x) => ({
          id: x.id,
          skillId: x.skill_id,
          title: x.title,
          pinned: x.pinned === 1,
          msgCount: x.msg_count,
          updatedAt: x.updated_at,
        })),
      });
    }

    // ---------- get ----------
    if (op === "get") {
      const id = cleanId(body.id);
      if (!id) return fail(res, 400, "BAD_ID", "รหัสแชทไม่ถูกต้อง");
      const own = await ownsConversation(owner, id);
      if (!own.exists || !own.mine) return fail(res, 404, "NOT_FOUND", "ไม่พบแชทนี้");
      const [c, m] = await sql([
        {
          sql: "SELECT id, skill_id, title, pinned, updated_at FROM conversations WHERE id = ?",
          args: [T(id)],
        },
        {
          sql: "SELECT id, role, text, image_count, ts FROM messages WHERE conversation_id = ? ORDER BY seq ASC",
          args: [T(id)],
        },
      ]);
      const conv = c.rows[0];
      return res.status(200).json({
        ok: true,
        conversation: {
          id: conv.id,
          skillId: conv.skill_id,
          title: conv.title,
          pinned: conv.pinned === 1,
          updatedAt: conv.updated_at,
        },
        messages: m.rows.map((x) => ({
          id: x.id,
          role: x.role,
          text: x.text,
          imageCount: x.image_count,
          ts: x.ts,
        })),
      });
    }

    // ---------- save ----------
    if (op === "save") {
      const id = cleanId(body.id);
      const skillId = String(body.skillId || "").trim().slice(0, 20);
      if (!id || !skillId) return fail(res, 400, "BAD_ARGS", "ข้อมูลไม่ครบ");

      const incoming = (Array.isArray(body.messages) ? body.messages : [])
        .slice(0, 10)
        .map((m) => ({
          id: cleanMsgId(m?.id),
          role: m?.role === "user" ? "user" : m?.role === "model" ? "model" : "",
          text: cleanText(m?.text),
          imageCount: Math.min(10, Math.max(0, Number(m?.imageCount) || 0)),
          seq: Math.max(0, Math.trunc(Number(m?.seq) || 0)),
          ts: Number(m?.ts) || Date.now(),
        }))
        .filter((m) => m.id && m.role && m.text);
      if (incoming.length === 0) return fail(res, 400, "EMPTY", "ไม่มีข้อความให้บันทึก");

      const now = Date.now();
      const own = await ownsConversation(owner, id);
      if (own.exists && !own.mine) return fail(res, 403, "FORBIDDEN", "ไม่มีสิทธิ์ในแชทนี้");

      const addBytes = incoming.reduce((s, m) => s + byteLen(m.text), 0);
      const addCount = incoming.length;
      if (own.exists) {
        if (own.row.msg_count + addCount > MAX_MSGS_PER_CONV || own.row.bytes + addBytes > MAX_BYTES_PER_CONV) {
          return fail(res, 413, "CONV_FULL", "แชทนี้ยาวถึงลิมิตแล้ว กรุณากด “+ แชทใหม่” เพื่อเริ่มต่อค่ะ");
        }
      } else if (addBytes > MAX_BYTES_PER_CONV) {
        return fail(res, 413, "CONV_FULL", "ข้อความยาวเกินลิมิตค่ะ");
      }

      const title = String(body.title || "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) || `[${skillId.toUpperCase()}] แชทใหม่`;
      const stmts = [];
      let evicted = [];

      if (!own.exists) {
        stmts.push({
          sql: `INSERT INTO conversations (id, owner, skill_id, title, pinned, msg_count, bytes, created_at, updated_at)
                VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?)`,
          args: [T(id), T(owner), T(skillId), T(title), I(now), I(now)],
        });
      }
      incoming.forEach((m) => {
        stmts.push({
          // ลำดับ (seq) ให้เซิร์ฟเวอร์กำหนดเอง = ต่อท้ายข้อความล่าสุดในแชทนั้นเสมอ
          // กัน 2 เครื่องที่คุยแชทเดียวกันส่งเลขลำดับชนกันแล้วข้อความสลับกัน
          sql: `INSERT OR IGNORE INTO messages (id, conversation_id, seq, role, text, image_count, ts)
                VALUES (?, ?, (SELECT COALESCE(MAX(seq), -1) + 1 FROM messages WHERE conversation_id = ?), ?, ?, ?, ?)`,
          args: [T(m.id), T(id), T(id), T(m.role), T(m.text), I(m.imageCount), I(m.ts)],
        });
      });
      // คำนวณจำนวน/ขนาดใหม่จากข้อมูลจริง (กันนับซ้ำเวลาเซฟซ้ำ)
      stmts.push({
        sql: `UPDATE conversations SET
                msg_count = (SELECT COUNT(*) FROM messages WHERE conversation_id = ?),
                bytes = (SELECT COALESCE(SUM(LENGTH(CAST(text AS BLOB))), 0) FROM messages WHERE conversation_id = ?),
                updated_at = ?
              WHERE id = ? AND owner = ?`,
        args: [T(id), T(id), I(now), T(id), T(owner)],
      });

      if (!own.exists) {
        // Rolling Limit: เก็บแชทที่ไม่ปักหมุดล่าสุด KEEP_UNPINNED รายการ ลบที่เก่าสุดเกินลิมิตทิ้ง
        const [old] = await sql([
          {
            sql: `SELECT id FROM conversations WHERE owner = ? AND pinned = 0
                  ORDER BY updated_at DESC LIMIT -1 OFFSET ?`,
            args: [T(owner), I(KEEP_UNPINNED - 1)], // -1 เผื่อแชทใหม่ที่กำลังจะเพิ่ม
          },
        ]);
        evicted = old.rows.map((r) => r.id).filter((x) => x !== id);
        evicted.forEach((eid) => {
          stmts.push({ sql: "DELETE FROM messages WHERE conversation_id = ?", args: [T(eid)] });
          stmts.push({ sql: "DELETE FROM conversations WHERE id = ? AND owner = ? AND pinned = 0", args: [T(eid), T(owner)] });
        });
      }

      await sql(stmts, { atomic: true });
      return res.status(200).json({ ok: true, id, evicted });
    }

    // ---------- pin ----------
    if (op === "pin") {
      const id = cleanId(body.id);
      const want = body.pinned ? 1 : 0;
      const own = await ownsConversation(owner, id);
      if (!own.exists || !own.mine) return fail(res, 404, "NOT_FOUND", "ไม่พบแชทนี้");
      if (want === 1 && own.row.pinned !== 1) {
        const [c] = await sql([
          { sql: "SELECT COUNT(*) AS n FROM conversations WHERE owner = ? AND pinned = 1", args: [T(owner)] },
        ]);
        if ((c.rows[0]?.n || 0) >= MAX_PINNED) {
          return fail(res, 409, "PIN_LIMIT", `ปักหมุดได้สูงสุด ${MAX_PINNED} แชท ลองเลิกปักหมุดอันอื่นก่อนนะคะ`);
        }
      }
      await sql([
        { sql: "UPDATE conversations SET pinned = ? WHERE id = ? AND owner = ?", args: [I(want), T(id), T(owner)] },
      ]);
      return res.status(200).json({ ok: true, id, pinned: want === 1 });
    }

    // ---------- delete ----------
    if (op === "delete") {
      const id = cleanId(body.id);
      const own = await ownsConversation(owner, id);
      if (!own.exists || !own.mine) return res.status(200).json({ ok: true, id }); // ลบไปแล้ว ถือว่าสำเร็จ
      await sql(
        [
          { sql: "DELETE FROM messages WHERE conversation_id = ?", args: [T(id)] },
          { sql: "DELETE FROM conversations WHERE id = ? AND owner = ?", args: [T(id), T(owner)] },
        ],
        { atomic: true }
      );
      return res.status(200).json({ ok: true, id });
    }

    return fail(res, 400, "BAD_OP", "คำสั่งไม่ถูกต้อง");
  } catch (err) {
    if (err?.code === "NO_DB") {
      return res.status(200).json({ ok: false, disabled: true, code: "NO_DB", error: "ยังไม่ได้ตั้งค่าฐานข้อมูลประวัติแชท" });
    }
    return fail(res, 500, "SERVER", "ระบบประวัติแชทขัดข้องชั่วคราว ลองใหม่อีกครั้งนะคะ");
  }
}
