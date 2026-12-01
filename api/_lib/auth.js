// 🔒 ระบบตรวจสอบรหัสเข้าใช้งานนักเรียน 10,000+ รหัส + กฎเหล็ก 1 รหัส = 1 เครื่อง (เตะเครื่องเก่าออกทันที!)
import crypto from "node:crypto";
import { getStarterCodesMap } from "./starter-codes-10k.js";
import { getAdminCodes } from "./admin-codes.js";
import {
  generateNewSessionId,
  sanitizeClientDeviceId,
  registerSingleDeviceLogin,
  checkIsActiveDeviceSession,
} from "./device-session-store.js";

const COOKIE_NAME = "krumay_studio_v3_session";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // จำสิทธิ์เข้าห้องเรียน 14 วัน (หากไม่มีเครื่องอื่นแย่งล็อกอินซ้อน)
const SHEET_CACHE_TTL_MS = 3 * 60 * 1000; // อัปเดตข้อมูลจาก Google Sheets ทุก 3 นาที (เดิม 10 วินาที ทำให้กิน CPU สูงมาก)

let cachedSheetMap = null;
let lastSheetFetchAt = 0;

function getSigningSecret() {
  return (
    process.env.SESSION_SECRET ||
    crypto
      .createHash("sha256")
      .update(
        `krumay-studio-v4-secret::${process.env.ADMIN_MASTER_CODE || "krumay-vip"}::${
          process.env.STUDENT_PASSWORDS || "krumay-10k"
        }`
      )
      .digest("hex")
  );
}

function signPayload(payloadB64) {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function resolveGoogleSheetCsvUrl(rawInput = "") {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return "";

  if (trimmed.includes("output=csv") || trimmed.includes("out:csv") || trimmed.endsWith(".csv")) {
    return trimmed;
  }

  const docMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (docMatch && docMatch[1]) {
    const sheetId = docMatch[1];
    const gidMatch = trimmed.match(/[?#&]gid=([0-9]+)/);
    const gidParam = gidMatch && gidMatch[1] ? `&gid=${gidMatch[1]}` : "";
    return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
  }

  if (/^[a-zA-Z0-9-_]{25,}$/.test(trimmed) && !trimmed.includes("/")) {
    return `https://docs.google.com/spreadsheets/d/${trimmed}/export?format=csv`;
  }

  return trimmed;
}

function parseCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export async function loadGoogleSheetCodesMap() {
  const rawUrl =
    process.env.STUDENT_SHEET_CSV_URL ||
    process.env.GOOGLE_SHEET_CSV_URL ||
    process.env.GOOGLE_SHEET_URL ||
    "";
  const csvUrl = resolveGoogleSheetCsvUrl(rawUrl);
  if (!csvUrl) return null;

  const now = Date.now();
  if (cachedSheetMap && now - lastSheetFetchAt < SHEET_CACHE_TTL_MS) {
    return cachedSheetMap;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(csvUrl, {
      method: "GET",
      redirect: "follow",
      headers: {
        "Cache-Control": "no-cache",
        Accept: "text/csv,text/plain,*/*",
        "User-Agent": "KruMayStudio-AuthSync/3.1",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return cachedSheetMap;
    }

    const rawText = (await resp.text()).replace(/^\uFEFF/, "");
    if (rawText.trim().startsWith("<!DOCTYPE html") || rawText.trim().startsWith("<html")) {
      return cachedSheetMap;
    }

    const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const codeIdx = Math.max(
      0,
      headers.findIndex((h) => h.includes("code") || h.includes("รหัส"))
    );
    const nameIdx = headers.findIndex((h) => h.includes("name") || h.includes("ชื่อ"));
    const cohortIdx = headers.findIndex(
      (h) => h.includes("cohort") || h.includes("รุ่น") || h.includes("กลุ่ม")
    );
    const statusIdx = headers.findIndex(
      (h) => h.includes("status") || h.includes("active") || h.includes("สถานะ")
    );
    // คอลัมน์ G (index 6) หรือหัวตารางที่มีคำว่า session สำหรับเก็บ active_session_id
    const sessionIdx = headers.findIndex((h) => h.includes("session"));

    const nextMap = new Map();
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const code = (cols[codeIdx] || "").trim().toUpperCase();
      if (!code) continue;
      nextMap.set(code, {
        studentName:
          nameIdx >= 0 && cols[nameIdx] ? cols[nameIdx].trim() : "นักเรียนครูเมย์",
        cohort:
          cohortIdx >= 0 && cols[cohortIdx] ? cols[cohortIdx].trim() : "ห้องเรียนครูเมย์",
        status:
          statusIdx >= 0 && cols[statusIdx]
            ? cols[statusIdx].trim().toUpperCase()
            : "ACTIVE",
        activeSessionId:
          sessionIdx >= 0 && cols[sessionIdx]
            ? cols[sessionIdx].trim()
            : cols[6]
            ? cols[6].trim()
            : "",
      });
    }

    if (nextMap.size > 0) {
      cachedSheetMap = nextMap;
      lastSheetFetchAt = now;
      return nextMap;
    }
    return cachedSheetMap;
  } catch {
    return cachedSheetMap;
  }
}

export function getEnvPasswordsList() {
  const raw = process.env.STUDENT_PASSWORDS || process.env.ACCESS_PASSWORD || "";
  return raw
    .split(/[\n,]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export async function verifyStudentAccessCode(rawInput = "") {
  const cleanInput = String(rawInput || "").trim();
  const normalized = cleanInput.toUpperCase();
  if (!normalized || normalized.length < 4) {
    return {
      valid: false,
      reason: "MISSING_CODE",
      message: "กรุณากรอกรหัสเข้าใช้งานส่วนตัวที่ได้รับจากครูเมย์ก่อนนะคะ",
    };
  }

  // 1) รหัสหลักของครูเมย์ (Admin Master Code)
  const adminCodes = getAdminCodes();
  if (adminCodes.includes(normalized)) {
    return {
      valid: true,
      code: normalized,
      studentName: normalized === adminCodes[0] ? "ครูเมย์ (Admin)" : "ผู้ดูแลระบบ (Admin)",
      cohort: "ผู้ดูแลระบบ",
      activeSessionId: "",
      source: "admin",
    };
  }

  // 2) ตรวจสอบจาก Google Sheets แบบเรียลไทม์
  const sheetMap = await loadGoogleSheetCodesMap();
  if (sheetMap && sheetMap.size > 0) {
    const row = sheetMap.get(normalized);
    if (row) {
      const allowedStatuses = new Set([
        "ACTIVE",
        "TRUE",
        "1",
        "YES",
        "OK",
        "เปิดใช้งาน",
        "ปกติ",
      ]);
      if (!allowedStatuses.has(row.status)) {
        return {
          valid: false,
          reason: "CODE_SUSPENDED",
          message:
            "รหัสเข้าใช้งานนี้ถูกระงับสิทธิ์ชั่วคราวหรือหมดอายุแล้ว กรุณาติดต่อครูเมย์นะคะ",
        };
      }
      return {
        valid: true,
        code: normalized,
        studentName: row.studentName,
        cohort: row.cohort,
        activeSessionId: row.activeSessionId || "",
        source: "google_sheet",
      };
    }

    if (String(process.env.STRICT_SHEET_ONLY || "").toLowerCase() === "true") {
      return {
        valid: false,
        reason: "NOT_IN_SHEET",
        message:
          "ไม่พบรหัสเข้าใช้งานนี้ในตารางทะเบียนนักเรียน กรุณาตรวจสอบตัวอักษรอีกครั้งนะคะ",
      };
    }
  }

  // 3) ตรวจสอบรหัสใน STUDENT_PASSWORDS (เผื่อเพิ่มรหัสพิเศษ)
  const envList = getEnvPasswordsList();
  for (const item of envList) {
    const [codePart, labelPart] = item.split(":");
    if (codePart && codePart.trim().toUpperCase() === normalized) {
      return {
        valid: true,
        code: normalized,
        studentName: (labelPart || "นักเรียนครูเมย์").trim(),
        cohort: "ห้องเรียนครูเมย์",
        activeSessionId: "",
        source: "env",
      };
    }
  }

  // 4) ตรวจสอบจากชุดรหัสเริ่มต้น 10,000 รหัส
  const disableBuiltIn =
    String(process.env.DISABLE_STARTER_CODES || "").toLowerCase() === "true";
  if (!disableBuiltIn) {
    const sheetHasBulkCodes = sheetMap && sheetMap.size >= 50;
    if (!sheetHasBulkCodes) {
      const starterMap = getStarterCodesMap();
      const starterHit = starterMap.get(normalized);
      if (starterHit) {
        return {
          valid: true,
          code: normalized,
          studentName: starterHit.studentName,
          cohort: starterHit.cohort,
          activeSessionId: "",
          source: "starter_10k",
        };
      }
    }
  }

  return {
    valid: false,
    reason: "INVALID_CODE",
    message:
      "รหัสเข้าใช้งานไม่ถูกต้อง กรุณาตรวจสอบตัวอักษรอีกครั้ง (เช่น KM00001-XXXXX) หรือทักรับรหัสส่วนตัวจากครูเมย์นะคะ",
  };
}

// ออกโทเคนผูกกับรหัสเครื่องล่าสุด (sid + iat + did) ย้ายสิทธิ์มาเครื่องใหม่ทันที และเตะเฉพาะเครื่องเก่าที่เปิดค้างไว้!
export async function issueSingleDeviceSessionToken(studentInfo, req, rawDeviceId = "") {
  const newSid = generateNewSessionId();
  const issuedAt = Date.now();
  const cleanDid = sanitizeClientDeviceId(rawDeviceId);
  await registerSingleDeviceLogin(studentInfo.code, newSid, issuedAt, cleanDid, req);

  const payload = {
    code: studentInfo.code,
    sid: newSid,
    iat: issuedAt,
    did: cleanDid,
    name: studentInfo.studentName || "นักเรียนครูเมย์",
    cohort: studentInfo.cohort || "",
    exp: issuedAt + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return { token: `${payloadB64}.${sig}`, sessionId: newSid };
}

export function parseCookies(cookieHeader = "") {
  const out = {};
  String(cookieHeader || "")
    .split(";")
    .forEach((pair) => {
      const idx = pair.indexOf("=");
      if (idx > -1) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        try {
          out[k] = decodeURIComponent(v);
        } catch {
          out[k] = v;
        }
      }
    });
  return out;
}

export async function verifySessionRequest(req) {
  const cookies = parseCookies(req.headers?.cookie || "");
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes(".")) {
    return { valid: false, reason: "NO_TOKEN" };
  }

  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return { valid: false, reason: "BAD_TOKEN" };

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!payload.exp || Date.now() > payload.exp || !payload.code) {
      return { valid: false, reason: "EXPIRED" };
    }

    // 1) ตรวจว่ายัง ACTIVE อยู่ใน Google Sheets หรือไม่
    const liveCheck = await verifyStudentAccessCode(payload.code);
    if (!liveCheck.valid) {
      return {
        valid: false,
        reason: liveCheck.reason || "CODE_REVOKED",
        message: liveCheck.message,
      };
    }

    // 2) สลับเครื่องได้อิสระ แต่ห้ามเปิดพร้อมกัน: เตะเฉพาะเครื่องเก่าที่เปิดค้างไว้ก่อนหน้าเท่านั้น!
    const deviceCheck = await checkIsActiveDeviceSession(
      payload.code,
      payload.sid || "",
      Number(payload.iat) || 0,
      payload.did || "",
      liveCheck.activeSessionId || "",
      req
    );
    if (!deviceCheck.active) {
      return {
        valid: false,
        reason: deviceCheck.reason || "KICKED_NEW_DEVICE",
        message:
          deviceCheck.message ||
          "รหัสของคุณถูกนำไปล็อกอินในอุปกรณ์อื่น ระบบจึงเตะเครื่องเดิมออกอัตโนมัติค่ะ (1 รหัส = 1 เครื่องเท่านั้น)",
      };
    }

    return {
      valid: true,
      code: liveCheck.code,
      studentName: deviceCheck.studentName || liveCheck.studentName,
      cohort: deviceCheck.cohort || liveCheck.cohort,
    };
  } catch {
    return { valid: false, reason: "PARSE_ERROR" };
  }
}

export function buildSessionCookie(token, req) {
  const isLocal =
    (req.headers?.host || "").startsWith("localhost") ||
    (req.headers?.host || "").startsWith("127.0.0.1");
  const secureFlag = isLocal ? "" : " Secure;";
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildLogoutCookie(req) {
  const isLocal =
    (req.headers?.host || "").startsWith("localhost") ||
    (req.headers?.host || "").startsWith("127.0.0.1");
  const secureFlag = isLocal ? "" : " Secure;";
  return `${COOKIE_NAME}=; Path=/; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=0`;
}
