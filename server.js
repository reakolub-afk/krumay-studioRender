// 🚀 เซิร์ฟเวอร์สำหรับรันบน Render (หรือเครื่องไหนก็ได้ที่มี Node 22) — ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
// ทำหน้าที่แทน Vercel: เสิร์ฟหน้าเว็บจากโฟลเดอร์ dist + เรียกไฟล์ใน api/*.js แบบเดียวกับ Vercel ทุกอย่าง
// ไฟล์ใน api/ ไม่ต้องแก้แม้แต่บรรทัดเดียว ใช้ร่วมกันได้ทั้ง Vercel และ Render
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, "dist");
const API_DIR = path.join(__dirname, "api");
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY_BYTES = 5 * 1024 * 1024; // เท่ากับลิมิตเดิมบน Vercel (~4.5MB)
const API_TIMEOUT_MS = 60 * 1000; // เท่ากับ maxDuration: 60 ใน vercel.json

// หัวข้อความปลอดภัยเดียวกับ vercel.json
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

// ---------- ส่วน API: เลียนแบบ req/res ของ Vercel ----------
const handlerCache = new Map();

async function loadHandler(name) {
  if (handlerCache.has(name)) return handlerCache.get(name);
  const file = path.join(API_DIR, `${name}.js`);
  if (!fs.existsSync(file)) return null;
  const mod = await import(pathToFileURL(file).href);
  const fn = typeof mod.default === "function" ? mod.default : null;
  handlerCache.set(name, fn);
  return fn;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseBody(buf, contentType = "") {
  if (!buf || buf.length === 0) return undefined;
  const text = buf.toString("utf8");
  const ct = contentType.toLowerCase();
  if (ct.includes("application/json")) {
    try {
      return JSON.parse(text);
    } catch {
      return text; // ไฟล์ api รองรับ body เป็นข้อความอยู่แล้ว
    }
  }
  if (ct.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  return text;
}

function addVercelHelpers(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    if (!res.headersSent && !res.getHeader("Content-Type")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(data));
    return res;
  };
  res.send = (data) => {
    if (data === undefined || data === null) {
      res.end();
    } else if (Buffer.isBuffer(data)) {
      res.end(data);
    } else if (typeof data === "object") {
      return res.json(data);
    } else {
      if (!res.headersSent && !res.getHeader("Content-Type")) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
      }
      res.end(String(data));
    }
    return res;
  };
  res.redirect = (a, b) => {
    const [code, loc] = typeof a === "number" ? [a, b] : [307, a];
    res.statusCode = code;
    res.setHeader("Location", loc);
    res.end();
    return res;
  };
  return res;
}

async function handleApi(req, res, url) {
  const name = url.pathname.replace(/^\/api\//, "").replace(/\/+$/, "");
  // อนุญาตเฉพาะไฟล์ระดับบนของ api/ (ไม่เปิด api/_lib ออกสู่ภายนอก เหมือน Vercel)
  if (!/^[a-zA-Z0-9-]+$/.test(name)) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  const handler = await loadHandler(name);
  if (!handler) {
    res.statusCode = 404;
    return res.end("Not found");
  }

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  addVercelHelpers(res);
  req.query = Object.fromEntries(url.searchParams);
  req.cookies = {};

  if (req.method !== "GET" && req.method !== "HEAD") {
    const buf = await readBody(req);
    req.body = parseBody(buf, req.headers["content-type"] || "");
  }

  const timer = setTimeout(() => {
    if (!res.writableEnded) {
      if (!res.headersSent) {
        res.statusCode = 504;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      res.end(JSON.stringify({ error: "หมดเวลาประมวลผล (เกิน 60 วินาที) กรุณาลองใหม่อีกครั้งค่ะ" }));
    }
  }, API_TIMEOUT_MS);

  try {
    await handler(req, res);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- ส่วนหน้าเว็บ: เสิร์ฟไฟล์จาก dist ----------
function sendFile(res, filePath, isHashedAsset) {
  const ext = path.extname(filePath).toLowerCase();
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  res.setHeader(
    "Cache-Control",
    isHashedAsset ? "public, max-age=31536000, immutable" : "no-cache"
  );
  fs.createReadStream(filePath).pipe(res);
}

function handleStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = "/";
  }
  const filePath = path.normalize(path.join(DIST_DIR, pathname));
  if (filePath.startsWith(DIST_DIR + path.sep)) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        return sendFile(res, filePath, pathname.startsWith("/assets/"));
      }
    } catch {}
  }
  // ทุกหน้าที่ไม่ใช่ไฟล์ → index.html (เหมือน rewrites ใน vercel.json)
  const indexFile = path.join(DIST_DIR, "index.html");
  if (!fs.existsSync(indexFile)) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("ยังไม่ได้ build หน้าเว็บ (ไม่พบ dist/index.html) — ให้รัน npm run build ก่อน");
  }
  return sendFile(res, indexFile, false);
}

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const url = new URL(req.url || "/", "http://localhost");

  if (url.pathname === "/healthz") {
    res.setHeader("Content-Type", "text/plain");
    return res.end("ok");
  }

  try {
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      handleStatic(req, res, url);
    }
  } catch (err) {
    console.error("[server] error:", err);
    if (!res.headersSent) {
      res.statusCode = err?.statusCode || 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    if (!res.writableEnded) {
      res.end(
        JSON.stringify({
          error:
            err?.statusCode === 413
              ? "ไฟล์ที่ส่งมาใหญ่เกินไป กรุณาลดขนาดหรือจำนวนรูปค่ะ"
              : "เซิร์ฟเวอร์ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้งค่ะ",
        })
      );
    }
  }
});

server.requestTimeout = 0;
server.headersTimeout = 65 * 1000;
server.keepAliveTimeout = 65 * 1000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`KruMay Studio พร้อมใช้งานที่พอร์ต ${PORT}`);
});
