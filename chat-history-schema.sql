-- ============================================================================
-- KruMay AI Skill Studio — Chat History (ข้อความล้วน ไม่เก็บรูป)
-- ฐานข้อมูล: Turso (libSQL / SQLite)   รันครั้งเดียวผ่าน Turso Shell หรือ CLI
-- ============================================================================

-- owner = HMAC-SHA256(access_code, HISTORY_SECRET) เป็น hex
-- (ไม่เก็บรหัสนักเรียนตัวจริงในฐานข้อมูล ถ้าข้อมูลรั่ว ก็เอารหัสไปล็อกอินไม่ได้)
CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,                 -- uuid สร้างจากฝั่งเว็บ (ใช้ซ้ำได้ ไม่ซ้ำเมื่อเซฟซ้ำ)
  owner       TEXT NOT NULL,
  skill_id    TEXT NOT NULL,                    -- เช่น 'KM7'
  title       TEXT NOT NULL,                    -- เช่น '[KM7] กระทะสแตนเลส...'
  pinned      INTEGER NOT NULL DEFAULT 0,       -- 0 / 1
  msg_count   INTEGER NOT NULL DEFAULT 0,
  bytes       INTEGER NOT NULL DEFAULT 0,       -- ขนาดข้อความรวม ไว้คุมโควตาต่อคน
  created_at  INTEGER NOT NULL,                 -- epoch ms
  updated_at  INTEGER NOT NULL                  -- epoch ms (ใช้ตัดสินว่า "เก่าสุด")
);

-- ดึงรายการแชทของคนคนเดียว: ปักหมุดขึ้นก่อน แล้วเรียงตามล่าสุด
CREATE INDEX IF NOT EXISTS idx_conv_owner
  ON conversations (owner, pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT NOT NULL,                -- id ข้อความจากฝั่งเว็บ (กันเซฟซ้ำด้วย INSERT OR IGNORE)
  conversation_id TEXT NOT NULL,
  seq             INTEGER NOT NULL,             -- ลำดับในแชท (เซิร์ฟเวอร์กำหนดเอง = ต่อท้ายล่าสุดเสมอ)
  role            TEXT NOT NULL CHECK (role IN ('user', 'model')),
  text            TEXT NOT NULL,                -- ข้อความที่พิมพ์ / ผลลัพธ์ Prompt-สคริปต์จาก AI
  image_count     INTEGER NOT NULL DEFAULT 0,   -- เก็บแค่ "จำนวนรูปที่แนบ" ไม่เก็บตัวรูป
  ts              INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, id)             -- ไม่ใช้ id เดี่ยว กัน id ชนกันข้ามแชท/ข้ามคน
);

CREATE INDEX IF NOT EXISTS idx_msg_conv
  ON messages (conversation_id, seq);

-- ============================================================================
-- Rolling Limit  (รันฝั่งเซิร์ฟเวอร์ทุกครั้งที่ "สร้างแชทใหม่")
--   :owner      = hash ของรหัสนักเรียน
--   :keep       = จำนวนแชทที่ไม่ปักหมุดที่เก็บได้สูงสุด (เช่น 25)
-- เก็บ "ล่าสุด :keep รายการ" ที่ไม่ปักหมุด ที่เหลือ (เก่าสุด) ลบทิ้ง
-- ============================================================================

-- 1) หา id ที่ต้องลบ (เก่าสุดเกินลิมิต, ไม่นับที่ปักหมุด)
--    SELECT id FROM conversations
--    WHERE owner = :owner AND pinned = 0
--    ORDER BY updated_at DESC
--    LIMIT -1 OFFSET :keep;

-- 2) ลบข้อความก่อน แล้วลบแชท (ทำใน batch/transaction เดียวกัน)
--    DELETE FROM messages
--    WHERE conversation_id IN (<ids จากข้อ 1>);
--    DELETE FROM conversations
--    WHERE id IN (<ids จากข้อ 1>);

-- ============================================================================
-- ล้างแชทที่ไม่ได้แตะนานเกิน N วัน (ทางเลือก — รันตอนล็อกอินของแต่ละคน)
--    DELETE FROM messages WHERE conversation_id IN (
--      SELECT id FROM conversations
--      WHERE owner = :owner AND pinned = 0 AND updated_at < :cutoff_ms);
--    DELETE FROM conversations
--    WHERE owner = :owner AND pinned = 0 AND updated_at < :cutoff_ms;
-- ============================================================================

-- ============================================================================
-- ทะเบียนเครื่องล่าสุดของแต่ละรหัส (ล็อก 1 รหัส = 1 เครื่อง) — api/_lib/device-session-store.js สร้างให้อัตโนมัติ
-- CREATE TABLE IF NOT EXISTS device_sessions (
--   code TEXT PRIMARY KEY,        -- ค่าแฮชของรหัส
--   sid TEXT NOT NULL, iat INTEGER NOT NULL, did TEXT NOT NULL DEFAULT '',
--   dev TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL);
-- ============================================================================
