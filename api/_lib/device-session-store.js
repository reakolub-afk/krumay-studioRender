// 🔒 ระบบสลับเครื่องลื่นไหล + ห้ามใช้งานพร้อมกัน 2 เครื่อง (v5 QA-Passed: Self-Healing Device Handoff)
// กฎการทำงาน:
// 1) สลับอุปกรณ์ได้อิสระ (มือถือ / แท็บเล็ต / คอม) ล็อกอินเครื่องใหม่ใช้งานได้ยาวทันที ไม่มีเด้งหลุดเอง 100%
// 2) ล็อกเอาต์แล้วล็อกอินใหม่ในเครื่องเดิม หรือเปิดหลายแท็บในเบราว์เซอร์เดิม จะไม่เตะตัวเองเด็ดขาด (เช็กด้วย did)
// 3) เตะเฉพาะ "เครื่องเก่าคนละอุปกรณ์" ที่ล็อกอินไว้ก่อนหน้า (remoteIat > tokenIssuedAt และคนละ did)
// 4) มีระบบ Self-Healing: หากตอนล็อกอิน Google Sheets ตอบช้า ระบบจะซิงก์รหัสเครื่องใหม่ตามหลังให้อัตโนมัติ

import crypto from "node:crypto";
import { sql, T, I, getTurso, codeKey } from "./turso.js";
import { isAdminCode } from "./admin-codes.js";

// Cache ในหน่วยความจำของแต่ละ Vercel Instance
const memorySessionMap = new Map(); // code -> { sid, iat, did, updatedAt, checkedWebhookAt, deviceLabel }

// ============================================================================
// 🗄️ ทะเบียนกลาง "เครื่องล่าสุดของแต่ละรหัส" บน Turso (ฟรี ใช้ฐานข้อมูลตัวเดียวกับประวัติแชท)
// ทุกเซิร์ฟเวอร์ของ Vercel อ่านทะเบียนเดียวกัน จึงเตะเครื่องเก่าได้แม่นยำ ไม่ขึ้นกับหน่วยความจำของแต่ละตัว
// และเร็วกว่า Google Sheets มาก (มิลลิวินาที ไม่ใช่หลายวินาที) — ถ้าไม่ได้ตั้ง Turso จะข้ามไปใช้ระบบเดิมทั้งหมด
// ============================================================================
const TURSO_TIMEOUT_MS = 3500;
let deviceSchemaReady = false;

async function ensureDeviceSchema() {
  if (deviceSchemaReady) return;
  await sql(
    [
      {
        sql: `CREATE TABLE IF NOT EXISTS device_sessions (
          code TEXT PRIMARY KEY,           -- ค่าแฮชของรหัส (ไม่เก็บรหัสจริง)
          sid TEXT NOT NULL,
          iat INTEGER NOT NULL,            -- เวลาที่ล็อกอิน (epoch ms)
          did TEXT NOT NULL DEFAULT '',    -- รหัสเบราว์เซอร์ของเครื่องนั้น
          dev TEXT NOT NULL DEFAULT '',    -- ชื่อเครื่อง เช่น Android Phone • Chrome
          updated_at INTEGER NOT NULL)`,
      },
    ],
    { timeoutMs: TURSO_TIMEOUT_MS }
  );
  deviceSchemaReady = true;
}

// เขียน/ทับทะเบียน แต่ "ห้ามทับเครื่องที่ล็อกอินใหม่กว่า" (กันคำขอเก่าที่มาช้าไปทับของใหม่)
async function tursoUpsertDevice(normalizedCode, sid, iat, did, dev) {
  await ensureDeviceSchema();
  await sql(
    [
      {
        sql: `INSERT INTO device_sessions (code, sid, iat, did, dev, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(code) DO UPDATE SET
                sid = excluded.sid, iat = excluded.iat, did = excluded.did,
                dev = excluded.dev, updated_at = excluded.updated_at
              WHERE excluded.iat >= device_sessions.iat`,
        args: [T(codeKey(normalizedCode)), T(sid), I(iat), T(did), T(dev), I(Date.now())],
      },
    ],
    { timeoutMs: TURSO_TIMEOUT_MS }
  );
}

async function tursoReadDevice(normalizedCode) {
  await ensureDeviceSchema();
  const [r] = await sql(
    [
      {
        sql: "SELECT sid, iat, did, dev FROM device_sessions WHERE code = ?",
        args: [T(codeKey(normalizedCode))],
      },
    ],
    { timeoutMs: TURSO_TIMEOUT_MS }
  );
  return r.rows[0] || null;
}

export function generateNewSessionId() {
  return crypto.randomBytes(10).toString("hex");
}

export function sanitizeClientDeviceId(rawDid = "") {
  const cleaned = String(rawDid || "")
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 40);
  return cleaned || "";
}

export function extractDeviceSummary(req) {
  const ua = String(req.headers?.["user-agent"] || "");
  let device = "Web Browser";
  if (/iPad/i.test(ua)) device = "iPad";
  else if (/iPhone/i.test(ua)) device = "iPhone";
  else if (/Android/i.test(ua)) {
    device = /Mobile/i.test(ua) ? "Android Phone" : "Android Tablet";
  } else if (/Macintosh|Mac OS X/i.test(ua)) device = "Mac";
  else if (/Windows/i.test(ua)) device = "Windows PC";

  let browser = "";
  if (/Line\//i.test(ua)) browser = "LINE App";
  else if (/FBAN|FBAV/i.test(ua)) browser = "Facebook App";
  else if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  const rawIp = String(
    req.headers?.["x-forwarded-for"] || req.headers?.["x-real-ip"] || ""
  )
    .split(",")[0]
    .trim();

  return {
    deviceLabel: browser ? `${device} • ${browser}` : device,
    ipHint: rawIp ? rawIp.slice(0, 45) : "",
  };
}

function getUpstashConfig() {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

// แปลงค่า activeSessionId ที่เก็บในชีต รองรับทั้ง "sid@iat@did", "sid@iat", และรูปแบบเก่า "sid"
export function parseStoredSessionToken(rawVal = "") {
  const s = String(rawVal || "").trim();
  if (!s) return { sid: "", iat: 0, did: "" };
  const parts = s.split("@");
  return {
    sid: parts[0] || "",
    iat: Number(parts[1]) || 0,
    did: parts[2] || "",
  };
}

async function writeSessionToWebhook(webhookUrl, normalizedCode, combinedSessionValue, deviceLabel, ipHint, timeoutMs = 10500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const sep = webhookUrl.includes("?") ? "&" : "?";
  const writeUrl =
    `${webhookUrl}${sep}action=login` +
    `&code=${encodeURIComponent(normalizedCode)}` +
    `&sessionId=${encodeURIComponent(combinedSessionValue)}` +
    `&deviceLabel=${encodeURIComponent(deviceLabel)}` +
    `&ipHint=${encodeURIComponent(ipHint)}`;

  try {
    const resp = await fetch(writeUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "login",
        code: normalizedCode,
        sessionId: combinedSessionValue,
        deviceLabel,
        ipHint,
      }),
      signal: controller.signal,
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// บันทึกการล็อกอินเครื่องใหม่ (เขียนทับเครื่องเก่าทันที!)
export async function registerSingleDeviceLogin(code, sessionId, issuedAt, clientDeviceId, req) {
  const normalizedCode = String(code || "").trim().toUpperCase();
  const cleanDid = sanitizeClientDeviceId(clientDeviceId);
  const { deviceLabel, ipHint } = extractDeviceSummary(req);
  const now = Date.now();
  const combinedSessionValue = cleanDid
    ? `${sessionId}@${issuedAt}@${cleanDid}`
    : `${sessionId}@${issuedAt}`;

  // 1) อัปเดต Memory Cache ทันที
  memorySessionMap.set(normalizedCode, {
    sid: sessionId,
    iat: issuedAt,
    did: cleanDid,
    updatedAt: now,
    checkedWebhookAt: now,
    deviceLabel,
  });

  // รหัสหลักของครูเมย์ (Admin) ยกเว้นการเตะตัวเองเพื่อให้ครูเปิดเช็กหลายจอพร้อมกันได้สะดวก
  if (isAdminCode(normalizedCode) && process.env.LOCK_ADMIN_SINGLE_DEVICE !== "true") {
    return { ok: true, deviceLabel };
  }

  const tasks = [];

  // 1.5) ทะเบียนกลางบน Turso (ถ้าตั้งค่าไว้) — ตัวตัดสินหลักของการเตะเครื่องเก่า
  if (getTurso()) {
    tasks.push(
      tursoUpsertDevice(normalizedCode, sessionId, issuedAt, cleanDid, deviceLabel).catch(() => null)
    );
  }

  // 2) Upstash Redis / Vercel KV (ถ้ามี)
  const kv = getUpstashConfig();
  if (kv) {
    const key = `krumay:sid:${normalizedCode}`;
    const val = JSON.stringify({
      sid: sessionId,
      iat: issuedAt,
      did: cleanDid,
      dev: deviceLabel,
    });
    tasks.push(
      fetch(`${kv.url}/set/${encodeURIComponent(key)}/${encodeURIComponent(val)}?EX=1209600`, {
        method: "POST",
        headers: { Authorization: `Bearer ${kv.token}` },
      }).catch(() => null)
    );
  }

  // 3) Google Apps Script Webhook (รอสูงสุด 10.5 วินาทีเผื่อ Cold Start ของตาราง 10,000 แถว)
  const webhookUrl = (process.env.STUDENT_SHEET_WEBHOOK_URL || "").trim();
  if (webhookUrl) {
    tasks.push(
      writeSessionToWebhook(
        webhookUrl,
        normalizedCode,
        combinedSessionValue,
        deviceLabel,
        ipHint,
        10500
      )
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return { ok: true, deviceLabel };
}

// ตรวจสอบว่าเครื่องปัจจุบันยังเป็นเครื่องล่าสุดที่ล็อกอินอยู่หรือไม่ (ป้องกันบั๊กเตะตัวเอง 100% + Self-Healing!)
export async function checkIsActiveDeviceSession(
  code,
  tokenSessionId,
  tokenIssuedAt = 0,
  tokenDeviceId = "",
  sheetActiveSessionRaw = "",
  req = null
) {
  const normalizedCode = String(code || "").trim().toUpperCase();
  const cleanTokenDid = sanitizeClientDeviceId(tokenDeviceId);

  if (isAdminCode(normalizedCode) && process.env.LOCK_ADMIN_SINGLE_DEVICE !== "true") {
    return { active: true };
  }

  if (!tokenSessionId) {
    return {
      active: false,
      reason: "KICKED_NEW_DEVICE",
      message: "เซสชันได้รับการอัปเดต กรุณาเข้าสู่ระบบใหม่อีกครั้งนะคะ",
    };
  }

  // ฟังก์ชันตัดสินใจว่าจะเตะหรือไม่: เตะเฉพาะเมื่อเป็น "คนละ Session" + "คนละเบราว์เซอร์ (did ต่างกัน)" + "เวลาล็อกอินใหม่กว่าเครื่องนี้จริง (remoteIat > tokenIssuedAt)"!
  const shouldKickCurrentToken = (remoteSid, remoteIat, remoteDid) => {
    if (!remoteSid || remoteSid === tokenSessionId) return false;
    // หากมาจากเบราว์เซอร์เครื่องเดิมเป๊ะๆ (เช่น ล็อกเอาต์แล้วเข้าใหม่ หรือกดเบิ้ล) ห้ามเตะตัวเองเด็ดขาด!
    if (cleanTokenDid && remoteDid && cleanTokenDid === remoteDid) return false;
    // ต้องมีเวลาล็อกอินใหม่กว่าเครื่องนี้ชัดเจนเท่านั้น (ป้องกันข้อมูลเก่าที่ไม่มี @iat หรือค่าค้างเก่ามาเตะเครื่องใหม่ 100%!)
    if (tokenIssuedAt > 0 && remoteIat > tokenIssuedAt) return true;
    if (!tokenIssuedAt && remoteIat > 0) return true;
    return false;
  };

  // 0) ทะเบียนกลางบน Turso (ถ้าตั้งค่าไว้) — ทุกเซิร์ฟเวอร์เห็นตรงกัน ตัดสินได้ทันทีโดยไม่ต้องรอ Google Sheets
  let tursoSaidActive = false;
  if (getTurso()) {
    try {
      const row = await tursoReadDevice(normalizedCode);
      if (!row) {
        // ไม่มีบันทึก (เช่น เซสชันที่เปิดค้างไว้ก่อนเปิดระบบนี้) → ลงทะเบียนเครื่องนี้เป็นเครื่องปัจจุบันให้เอง
        const { deviceLabel } = req ? extractDeviceSummary(req) : { deviceLabel: "" };
        await tursoUpsertDevice(normalizedCode, tokenSessionId, tokenIssuedAt || Date.now(), cleanTokenDid, deviceLabel);
        tursoSaidActive = true;
      } else if (row.sid === tokenSessionId) {
        tursoSaidActive = true;
      } else if (shouldKickCurrentToken(row.sid, Number(row.iat) || 0, row.did || "")) {
        return {
          active: false,
          reason: "KICKED_NEW_DEVICE",
          message: `มีการสลับไปเข้าใช้งานรหัสนี้บนอุปกรณ์อื่น (${
            row.dev || "เครื่องใหม่"
          }) ระบบจึงออกจากระบบในเครื่องเดิมให้อัตโนมัติค่ะ (สลับเครื่องทำต่อได้ตลอด แต่ไม่เปิดใช้งานพร้อมกัน 2 เครื่องนะคะ)`,
        };
      } else {
        // เครื่องนี้ล็อกอินใหม่กว่าที่ลงทะเบียนไว้ (เช่น ตอนล็อกอินเขียนทะเบียนไม่ทัน) → ซ่อมทะเบียนให้ ไม่ใช่เตะ
        if (tokenIssuedAt > (Number(row.iat) || 0)) {
          const { deviceLabel } = req ? extractDeviceSummary(req) : { deviceLabel: "" };
          await tursoUpsertDevice(normalizedCode, tokenSessionId, tokenIssuedAt, cleanTokenDid, deviceLabel);
        }
        tursoSaidActive = true;
      }
    } catch {
      // ฐานข้อมูลสะดุด → ไม่เตะผู้ใช้มั่ว ใช้ระบบเดิมตรวจต่อ
    }
  }
  if (tursoSaidActive) {
    // รหัสถูกระงับ/หมดอายุ ตรวจจากลิงก์ CSV ของชีตใน verifyStudentAccessCode อยู่แล้ว (ทุก 3 นาที)
    // ถ้ามีลิงก์ CSV (หรือไม่มี Webhook ให้ถามต่อ) ตอบได้เลยโดยไม่ต้องรอชีตตัวช้า
    const csvConfigured = Boolean(
      process.env.STUDENT_SHEET_CSV_URL || process.env.GOOGLE_SHEET_CSV_URL || process.env.GOOGLE_SHEET_URL
    );
    if (csvConfigured || !(process.env.STUDENT_SHEET_WEBHOOK_URL || "").trim()) {
      return { active: true };
    }
  }

  // 1) เช็กกับ Upstash Redis / Vercel KV (ถ้ามี)
  const kv = getUpstashConfig();
  if (kv) {
    try {
      const key = `krumay:sid:${normalizedCode}`;
      const resp = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${kv.token}` },
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        if (data?.result) {
          const parsed = JSON.parse(data.result);
          if (shouldKickCurrentToken(parsed?.sid, Number(parsed?.iat) || 0, parsed?.did || "")) {
            return {
              active: false,
              reason: "KICKED_NEW_DEVICE",
              message: `มีการสลับไปเข้าใช้งานรหัสนี้บนอุปกรณ์อื่น (${
                parsed.dev || "เครื่องใหม่"
              }) ระบบจึงออกจากระบบในเครื่องเดิมให้อัตโนมัติค่ะ (สลับเครื่องทำต่อได้ตลอด แต่ไม่เปิดใช้งานพร้อมกัน 2 เครื่องนะคะ)`,
            };
          }
          return { active: true };
        }
      }
    } catch {
      // เช็กชั้นถัดไป
    }
  }

  const now = Date.now();
  const webhookUrl = (process.env.STUDENT_SHEET_WEBHOOK_URL || "").trim();
  let mem = memorySessionMap.get(normalizedCode);

  // 2) หาก Memory ของ Vercel Instance นี้เก่ากว่าโทเคนที่เพิ่งเข้ามา อัปเดตตามโทเคนใหม่ทันที
  if (mem && tokenIssuedAt && (!mem.iat || mem.iat < tokenIssuedAt)) {
    mem = {
      sid: tokenSessionId,
      iat: tokenIssuedAt,
      did: cleanTokenDid,
      updatedAt: now,
      checkedWebhookAt: 0,
      deviceLabel: mem.deviceLabel || "",
    };
    memorySessionMap.set(normalizedCode, mem);
  }

  if (mem && shouldKickCurrentToken(mem.sid, mem.iat, mem.did)) {
    return {
      active: false,
      reason: "KICKED_NEW_DEVICE",
      message: `มีการสลับไปเข้าใช้งานรหัสนี้บนเครื่องอื่น (${
        mem.deviceLabel || "อุปกรณ์ใหม่"
      }) เครื่องเดิมจึงถูกตัดการเชื่อมต่ออัตโนมัติค่ะ (สามารถสลับอุปกรณ์เรียนได้ตลอด แต่ไม่อนุญาตให้เปิดพร้อมกันนะคะ)`,
    };
  }

  // 3) เช็กสดกับ Google Apps Script Webhook ทุก 60 วินาที (เดิม 12 วินาที)
  if (webhookUrl) {
    const justLoggedInMs = tokenIssuedAt ? now - tokenIssuedAt : 999999;
    if (justLoggedInMs >= 8000 && (!mem || now - (mem.checkedWebhookAt || 0) > 60000)) {
      try {
        const sep = webhookUrl.includes("?") ? "&" : "?";
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const resp = await fetch(
          `${webhookUrl}${sep}code=${encodeURIComponent(normalizedCode)}&_t=${now}`,
          {
            method: "GET",
            redirect: "follow",
            headers: { "Cache-Control": "no-cache" },
            signal: controller.signal,
          }
        );
        clearTimeout(timer);

        if (resp.ok) {
          const wData = await resp.json().catch(() => ({}));
          if (wData?.ok && wData.found) {
            const allowedStatuses = new Set(["ACTIVE", "TRUE", "1", "YES", "OK", "เปิดใช้งาน", "ปกติ"]);
            if (wData.status && !allowedStatuses.has(String(wData.status).toUpperCase())) {
              return {
                active: false,
                reason: "CODE_SUSPENDED",
                message: "รหัสเข้าใช้งานนี้ถูกระงับสิทธิ์ชั่วคราวหรือหมดอายุแล้ว กรุณาติดต่อครูเมย์นะคะ",
              };
            }

            const { sid: remoteSid, iat: remoteIat, did: remoteDid } = parseStoredSessionToken(
              wData.activeSessionId || ""
            );

            // ระบบ Self-Healing อัตโนมัติ!
            // หากค่าใน Google Sheets ยังเป็นค่าเก่า (remoteIat < tokenIssuedAt หรือยังว่างอยู่) เพราะตอนกด Login ชีตโหลดช้า
            // ให้เขียนซิงก์รหัสเครื่องใหม่นี้ลงชีตซ้ำให้อัตโนมัติทันที เพื่อไปเตะเครื่องเก่าให้ชัวร์ 100% โดยไม่เตะเครื่องใหม่!
            if (tokenIssuedAt > 0 && (!remoteSid || remoteIat < tokenIssuedAt)) {
              const { deviceLabel, ipHint } = req
                ? extractDeviceSummary(req)
                : { deviceLabel: "Active Device", ipHint: "" };
              const healedVal = cleanTokenDid
                ? `${tokenSessionId}@${tokenIssuedAt}@${cleanTokenDid}`
                : `${tokenSessionId}@${tokenIssuedAt}`;
              await writeSessionToWebhook(
                webhookUrl,
                normalizedCode,
                healedVal,
                deviceLabel,
                ipHint,
                6500
              );
              memorySessionMap.set(normalizedCode, {
                sid: tokenSessionId,
                iat: tokenIssuedAt,
                did: cleanTokenDid,
                updatedAt: now,
                checkedWebhookAt: now,
                deviceLabel,
              });
              return {
                active: true,
                studentName: wData.studentName,
                cohort: wData.cohort,
              };
            }

            if (remoteSid) {
              memorySessionMap.set(normalizedCode, {
                sid: remoteSid,
                iat: remoteIat || now,
                did: remoteDid,
                updatedAt: now,
                checkedWebhookAt: now,
                deviceLabel: wData.activeDevice || "อุปกรณ์ใหม่",
              });

              if (shouldKickCurrentToken(remoteSid, remoteIat, remoteDid)) {
                return {
                  active: false,
                  reason: "KICKED_NEW_DEVICE",
                  message: `มีการสลับไปเข้าใช้งานรหัสนี้บนอุปกรณ์อื่น (${
                    wData.activeDevice || "เครื่องใหม่"
                  }) เครื่องเดิมจึงออกจากระบบอัตโนมัติค่ะ (สลับเครื่องใช้งานได้ตลอด แต่ห้ามเปิดใช้งานพร้อมกันนะคะ)`,
                };
              }

              return {
                active: true,
                studentName: wData.studentName,
                cohort: wData.cohort,
              };
            }
          }
        }
      } catch {
        // กรณีเน็ตสะดุดชั่วคราว ให้ทำงานต่อได้ไม่เด้งมั่ว
      }
    }
    return { active: true };
  }

  // 4) กรณีไม่ได้ผูก Webhook เลย (ใช้เฉพาะลิงก์ CSV อย่างเดียว)
  if (sheetActiveSessionRaw) {
    const { sid: csvSid, iat: csvIat, did: csvDid } = parseStoredSessionToken(sheetActiveSessionRaw);
    if (shouldKickCurrentToken(csvSid, csvIat, csvDid)) {
      return {
        active: false,
        reason: "KICKED_NEW_DEVICE",
        message:
          "มีการสลับไปเข้าใช้งานรหัสนี้บนอุปกรณ์อื่น เครื่องเดิมจึงออกจากระบบอัตโนมัติค่ะ (ห้ามเปิดใช้งานพร้อมกัน 2 เครื่องนะคะ)",
      };
    }
  }

  return { active: true };
}
