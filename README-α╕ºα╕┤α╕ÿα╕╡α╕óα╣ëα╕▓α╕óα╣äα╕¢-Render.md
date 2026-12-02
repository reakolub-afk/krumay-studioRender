# 🚀 วิธีย้ายเว็บจาก Vercel ไป Render (ฟรี)

รหัสนักเรียน ตาราง Google Sheets, Apps Script, ประวัติแชท (Turso) **ใช้ของเดิมทั้งหมด ไม่ต้องย้ายข้อมูล**
แค่ย้าย "ตัวเว็บ" ไปรันที่ Render และคัดลอกค่าตั้งค่า (Environment Variables) ไปให้ครบ

โค้ดชุดนี้ใช้ได้ทั้ง Vercel และ Render (ไฟล์ใน `api/` ไม่ได้แก้) ไฟล์ที่เพิ่มมาคือ
- `server.js` — ตัวเซิร์ฟเวอร์สำหรับ Render
- `render.yaml` — ค่าตั้งค่าสำเร็จรูปของ Render
- `package.json` — เพิ่มคำสั่ง `start`

---

## ขั้นที่ 1 — อัปโค้ดชุดนี้ขึ้น GitHub
อัปโหลดไฟล์ทั้งหมดทับ repo เดิม (หรือสร้าง repo ใหม่ก็ได้)

## ขั้นที่ 2 — จดค่า Environment Variables จาก Vercel
Vercel → โปรเจกต์ → **Settings → Environment Variables** → กดรูปตาเพื่อดูค่า แล้วคัดลอกเก็บไว้ **ทุกตัว** เช่น
- `STUDENT_SHEET_CSV_URL`
- `STUDENT_SHEET_WEBHOOK_URL`
- `ADMIN_MASTER_CODE`
- `SESSION_SECRET` ⚠️ ต้องเหมือนเดิมทุกตัวอักษร
- `HISTORY_SECRET` ⚠️ ต้องเหมือนเดิมทุกตัวอักษร (ถ้าเปลี่ยน ประวัติแชทเก่าของนักเรียนจะหาไม่เจอ)
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
- `GEMINI_API_KEY` (ถ้ามี)
- ตัวอื่นๆ ที่มีอยู่ใน Vercel ให้คัดลอกไปด้วยทั้งหมด

## ขั้นที่ 3 — สร้างเว็บบน Render
1. สมัคร https://render.com ด้วยบัญชี GitHub (ไม่ต้องใส่บัตรเครดิต)
2. กด **New + → Web Service** → เลือก repo ของเว็บนี้
3. ตั้งค่าดังนี้
   - **Name:** ตั้งชื่ออะไรก็ได้ เช่น `krumay-studio` (จะได้ลิงก์ `krumay-studio.onrender.com`)
   - **Region:** `Oregon (US West)` ⚠️ ห้ามเลือก Singapore — Google ปฏิเสธ IP ของ Render Singapore (User location is not supported)
   - **Runtime / Language:** `Node`
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
4. เลื่อนลงมาที่ **Environment Variables** → ใส่ค่าทุกตัวจากขั้นที่ 2
   (หรือกด **Add from .env** แล้ววางทีละบรรทัดแบบ `ชื่อ=ค่า`)
5. เพิ่มอีก 1 ตัว: `NODE_VERSION` = `22`
6. กด **Deploy Web Service** รอประมาณ 3–5 นาที จนขึ้นคำว่า **Live**

## ขั้นที่ 4 — ทดสอบ
- เปิดลิงก์ `https://ชื่อที่ตั้ง.onrender.com`
- ลองล็อกอินด้วยรหัส Admin และรหัสนักเรียน 1 รหัส
- ลองล็อกอินรหัสเดียวกันอีกเครื่อง → เครื่องแรกต้องถูกเตะออก
- ลองสร้างงาน 1 ครั้ง และเปิดแท็บประวัติ

## ขั้นที่ 5 — แจ้งนักเรียน
ส่งลิงก์ใหม่ให้นักเรียน ทุกคน **ล็อกอินใหม่ 1 ครั้งด้วยรหัสเดิม** (เพราะชื่อเว็บเปลี่ยน)
ถ้ามีโดเมนของตัวเอง ไปที่ Render → Settings → **Custom Domains** แล้วชี้โดเมนมาที่ Render ได้

---

## ⚠️ ข้อจำกัดของ Render แบบฟรี
- ถ้า **ไม่มีคนเข้าเว็บ 15 นาที** เว็บจะ "หลับ" คนแรกที่เข้ามาหลังจากนั้นต้องรอประมาณ **1 นาที** ให้เว็บตื่น แล้วจะเร็วตามปกติ
- แผนฟรีให้เวลารัน 750 ชั่วโมง/เดือน (พอสำหรับเปิดทั้งเดือน 1 เว็บ)
- ถ้าเกินโควตา Render จะหยุดเว็บไว้จนถึงต้นเดือนถัดไป **ไม่มีการเก็บเงิน**
- ถ้าไม่อยากให้เว็บหลับ อัปเกรดเป็นแผน Starter ($7/เดือน) ได้ภายหลัง

## 🔁 จะกลับไปใช้ Vercel ก็ได้
โค้ดชุดนี้ยังใช้กับ Vercel ได้เหมือนเดิม (Vercel ไม่สนใจไฟล์ `server.js` / `render.yaml`)
