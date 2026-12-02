import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Search,
  X,
  Menu,
  Copy,
  Check,
  RotateCcw,
  Send,
  ImagePlus,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Warehouse,
  Store,
  Boxes,
  ShoppingBag,
  Video,
  MessageSquare,
  Home,
  Film,
  Compass,
  Utensils,
  Shirt,
  Flame,
  HeartPulse,
  Skull,
  Smile,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Key,
  AlertTriangle,
  Wand2,
  Lock,
  LogOut,
  ExternalLink,
  Eye,
  EyeOff,
  ShieldCheck,
  Plus,
  Pin,
  PinOff,
  Trash2,
  History as HistoryIcon
} from 'lucide-react';
import { CATEGORIES, SKILLS_CONFIG } from './skillsPublicConfig.js';

// 🖼️ เก็บรูปของแชทไว้ "ในเครื่องนักเรียนเท่านั้น" (IndexedDB) — ไม่ขึ้น Cloud / ไม่ขึ้นประวัติ
// รูปอยู่จนกว่าจะกด "ล้างแชทนี้" / ลบแชท / ออกจากระบบ  (อีกเครื่องหนึ่งจะไม่เห็นรูป เห็นแค่ข้อความ)
const IMG_DB_NAME = 'krumay-chat-images-v1';
const IMG_STORE = 'msgimgs';
const IMG_MAX_ENTRIES = 300; // เกินนี้ลบของเก่าสุดก่อน กันเครื่องเต็ม
const imgStore = {
  _db: null,
  async open() {
    if (this._db) return this._db;
    this._db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(IMG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(IMG_STORE, { keyPath: 'key' });
        store.createIndex('convId', 'convId');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._db;
  },
  _tx(mode, fn) {
    return this.open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(IMG_STORE, mode);
          const out = fn(tx.objectStore(IMG_STORE));
          tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        })
    );
  },
  async save(convId, msgId, images) {
    try {
      const urls = (images || [])
        .filter((im) => im && im.previewUrl)
        .map((im) => ({ id: im.id, name: im.name, previewUrl: im.previewUrl }));
      if (!convId || !msgId || urls.length === 0) return;
      await this._tx('readwrite', (st) =>
        st.put({ key: `${convId}:${msgId}`, convId, msgId, urls, ts: Date.now() })
      );
      this.prune();
    } catch (_) {}
  },
  async loadConv(convId) {
    try {
      const rows = await this._tx('readonly', (st) => st.index('convId').getAll(convId));
      const map = new Map();
      (rows || []).forEach((r) => map.set(r.msgId, r.urls));
      return map;
    } catch (_) {
      return new Map();
    }
  },
  async deleteConv(convId) {
    try {
      if (!convId) return;
      await this._tx('readwrite', (st) => {
        const req = st.index('convId').openKeyCursor(IDBKeyRange.only(convId));
        req.onsuccess = () => {
          const c = req.result;
          if (c) {
            st.delete(c.primaryKey);
            c.continue();
          }
        };
        return req;
      });
    } catch (_) {}
  },
  async clearAll() {
    try {
      await this._tx('readwrite', (st) => st.clear());
    } catch (_) {}
  },
  async prune() {
    try {
      const rows = await this._tx('readonly', (st) => st.getAll());
      if (!rows || rows.length <= IMG_MAX_ENTRIES) return;
      const old = rows.sort((a, b) => a.ts - b.ts).slice(0, rows.length - IMG_MAX_ENTRIES);
      await this._tx('readwrite', (st) => {
        old.forEach((r) => st.delete(r.key));
      });
    } catch (_) {}
  }
};

const STORAGE_STUDENT_KEY = 'krumay_studio_student_gemini_key_v3';
const STORAGE_STUDENT_KEY_TIER = 'krumay_studio_student_key_tier_v1';
const STORAGE_DEVICE_ID_KEY = 'krumay_studio_device_id_v1';

function getOrCreateClientDeviceId() {
  try {
    let did = localStorage.getItem(STORAGE_DEVICE_ID_KEY);
    if (!did || did.length < 8) {
      const rand =
        Math.random().toString(36).slice(2, 10) +
        Date.now().toString(36).slice(-6);
      did = `dev_${rand}`;
      localStorage.setItem(STORAGE_DEVICE_ID_KEY, did);
    }
    return did;
  } catch (_) {
    return '';
  }
}

const ALL_MODEL_CATALOG_GUIDE = [
  {
    id: 'auto-free-hunt',
    zone: 'standard',
    shortLabel: '🔄 อัตโนมัติ • หาโควตาฟรีให้เอง (แนะนำ | ฟรี 0฿ | Paid ~0.08–0.16฿/คลิก)',
    badge: 'อัตโนมัติ • สลับหาโควตาฟรีข้ามรุ่น',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ปกติ ~0.08–0.16฿/คลิก (ถ้ารุ่นถูกเต็มหมด อาจสลับไป Hydrogen ~0.42–0.90฿) — แจ้งราคาจริงใต้ทุกคำตอบ',
    speedTag: '🔄 รุ่นไหนโควตาหมด ระบบสลับไปรุ่นที่ยังเหลือให้เอง',
    quotaText: 'คีย์ฟรี 0฿/คลิก (ไล่หาโควตาฟรีได้สูงสุด 10 รุ่น) | คีย์ Paid ปกติ ~0.08–0.16฿/คลิก, สูงสุด ~0.90฿ ถ้าต้องใช้ Hydrogen',
    bestFor: 'ค่าเริ่มต้นที่แนะนำ! Google แยกโควตาฟรีเป็นรายรุ่น ถ้ารุ่นหนึ่งหมด ระบบจะไล่ใช้รุ่นถัดไปที่ยังมีโควตาให้อัตโนมัติ — คีย์ Paid จะใช้เฉพาะรุ่นราคาถูก ไม่สลับไปรุ่นแพงเอง',
    detail: 'คีย์ฟรี: 3.5 Flash-Lite ➔ 3 Flash ➔ 3.1 Flash-Lite ➔ 3.5 Flash ➔ 3.8 Flash ➔ 3.6 Flash ➔ 4 Hydrogen ➔ Gemma 4 (31B / 26B) ➔ 2.5 Flash • คีย์ Paid: 3.5 Flash-Lite (~0.12฿) ➔ 3.1 Flash-Lite (~0.08฿) ➔ 3 Flash (~0.16฿) ➔ 2.5 Flash-Lite (~0.03฿) ➔ 3.8 Flash (~0.21฿) ➔ 3.6 Flash (~0.21฿) ➔ 4 Hydrogen (~0.42–0.90฿, ตัวสุดท้าย)',
    colorClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    menuName: '🔄 อัตโนมัติ (แนะนำ)',
    freeNote: 'สลับหาโควตาฟรีข้ามได้ถึง 10 รุ่นให้เอง',
    paidNote: 'ใช้รุ่นถูกสุดก่อนเสมอ'
  },
  {
    id: 'gemini-3-flash-preview',
    zone: 'standard',
    shortLabel: '🎨 Gemini 3 Flash • อ่านรูปละเอียด เขียน Prompt ภาพ/วิดีโอเก่ง (ฟรี 0฿ | Paid ~0.16฿/คลิก)',
    badge: 'Gemini 3 Flash • เก่งงานภาพ/วิดีโอ',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ~0.16฿/คลิก (~62 คลิก = 10฿)',
    speedTag: '🎨 วิเคราะห์รูปสินค้าละเอียด บรรยายฉาก/แสง/มุมกล้องได้ดี',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.16฿/คลิก (~62 คลิก = 10฿)',
    bestFor: 'เหมาะกับการส่งรูปแล้วขอคำสั่ง (Prompt) สร้างภาพและวิดีโอแบบละเอียด เช่น บรรยายสินค้า ฉาก แสง มุมกล้อง การเคลื่อนไหว',
    detail: 'รุ่น Preview ของ Google • เรตทางการ $0.50 / $3.00 ต่อ 1M Tokens • ถ้าเต็ม ระบบสลับไป 3.5 / 3.1 Flash-Lite ให้เอง',
    colorClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
    menuName: '🎨 Gemini 3 Flash',
    freeNote: 'อ่านรูปละเอียด เขียน Prompt ภาพ/วิดีโอเก่ง',
    paidNote: 'อ่านรูปละเอียด เขียน Prompt ภาพ/วิดีโอเก่ง'
  },
  {
    id: 'gemma-4-31b-it',
    zone: 'standard',
    shortLabel: '🆓 Gemma 4 (31B) • โควตาฟรีแยกต่างหาก (เฉพาะคีย์ฟรี 0฿)',
    badge: 'Gemma 4 31B • โควตาฟรีสำรอง',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ใช้รุ่นนี้ไม่ได้ (ระบบใช้ 3.5 Flash-Lite แทน ~0.12฿/คลิก)',
    speedTag: '🆓 โควตาฟรีไม่ปนกับตระกูล Gemini — ใช้ต่อได้ตอน Gemini หมดโควตา',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ใช้ไม่ได้ (Google เปิดให้เฉพาะ Free Tier)',
    bestFor: 'ตัวสำรองตอนโควตาฟรีของ Gemini หมด อ่านรูปได้ เขียน Prompt ได้ แต่ภาษาไทยอาจลื่นไหลน้อยกว่า Gemini เล็กน้อย',
    detail: 'โมเดลเปิด (Open model) ของ Google ให้ใช้ผ่าน Gemini API • สำรองด้วย Gemma 4 26B และ 3.5 Flash-Lite',
    colorClass: 'bg-lime-50 text-lime-800 border-lime-200',
    menuName: '🆓 Gemma 4 (31B)',
    freeNote: 'โควตาฟรีแยกต่างหาก (ภาษาไทยรองจาก Gemini)',
    paidNote: ''
  },
  // ================= โซนที่ 1: รองรับทั้งคีย์ฟรี 0฿ และคีย์ Paid (ท่อไวไร้คิวค้าง) =================
  {
    id: 'smooth-lite-express',
    zone: 'standard',
    shortLabel: '⚡ ท่อไวลื่นปรู๊ด ไร้คิวค้าง (ฟรี 0฿ | Paid ~0.12฿/คลิก) — แนะนำ!',
    badge: 'Smooth Lite Express • ลื่นสุดไม่แย่งคิว',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ~0.12฿/คลิก (~84 คลิก = 10฿)',
    speedTag: '⚡ ท่อโล่งพิเศษ ไม่ติดคิว 503 ตอนดึก',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.12฿/คลิก (ลื่นไวเหมือนแอป Gemini)',
    bestFor: 'เหมาะที่สุดเป็นค่าเริ่มต้น! วิ่งเข้าเซิร์ฟเวอร์ตระกูล Lite ที่ท่อกว้างและคนแย่งน้อยที่สุด ตอบไวใน 2–5 วินาที',
    detail: 'ลำดับท่อไว: Gemini 3.5 Flash-Lite ➔ Gemini 3.1 Flash-Lite ➔ Gemini 4 Hydrogen',
    colorClass: 'bg-emerald-50 text-emerald-800 border-emerald-200'
  },
  {
    id: 'gemini-3.5-flash-lite',
    zone: 'standard',
    shortLabel: '🚀 Gemini 3.5 Flash-Lite (ฟรี 0฿ | Paid ~0.12฿/คลิก)',
    badge: 'Gemini 3.5 Flash-Lite • คุ้มค่าตัวหลัก',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ~0.12฿/คลิก (~84 คลิก = 10฿)',
    speedTag: '🚀 ลื่นไว มาตรฐานเดียวกับแอป Gemini',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.12฿/คลิก (~84 คลิก = 10฿)',
    bestFor: 'ให้ฟีลลิ่งเหมือนเล่นในแอป Gemini เมลส่วนตัวเป๊ะ อ่านฉลากสินค้าแม่น แยกกล่อง Copy เป๊ะ ราคาเบาสุดๆ',
    detail: 'เรตทางการ $0.30 / $2.50 ต่อ 1M Tokens • ดูรูปพร้อมกันสูงสุด 10 รูปแบบไม่สะดุด',
    colorClass: 'bg-teal-50 text-teal-800 border-teal-200',
    menuName: '🚀 Gemini 3.5 Flash-Lite',
    freeNote: 'เร็ว คุ้ม โควตาฟรีเยอะ',
    paidNote: 'ตัวหลัก คุ้มสุด'
  },
  {
    id: 'gemini-3.1-flash-lite',
    zone: 'standard',
    shortLabel: '💨 Gemini 3.1 Flash-Lite • ถูกที่สุด/ท่อโล่งสุด (ฟรี 0฿ | Paid ~0.08฿/คลิก)',
    badge: 'Gemini 3.1 Flash-Lite • ประหยัดสูงสุด',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ~0.08฿/คลิก (~126 คลิก = 10฿)',
    speedTag: '💨 เซิร์ฟเวอร์โล่งมาก แทบไม่เคยติดคิว',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.08฿/คลิก (~126 คลิก = 10฿)',
    bestFor: 'สายขยันปั้นคลิปวันละหลายสิบชิ้น ประหยัดเงินที่สุดในระบบ (กด 12–13 คลิกเพิ่งเสียเงินแค่ 1 บาท!)',
    detail: 'เรตทางการ $0.25 / $1.50 ต่อ 1M Tokens • ท่อแยกความเร็วสูงสำหรับงานปริมาณมาก',
    colorClass: 'bg-sky-50 text-sky-800 border-sky-200',
    menuName: '💨 Gemini 3.1 Flash-Lite',
    freeNote: 'เบา เร็ว โควตาฟรีเยอะ',
    paidNote: 'ถูกที่สุด'
  },
  {
    id: 'gemini-3.8-flash',
    zone: 'standard',
    shortLabel: '⭐ Gemini 3.8 Flash • เก่งสุดในตระกูล Flash (ฟรี 0฿ | Paid ~0.21฿/คลิก ถึง 31 ธ.ค.)',
    badge: 'Gemini 3.8 Flash • เก่งสุดตระกูล Flash',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก (โควตาฟรีต่อวันน้อยกว่า Flash-Lite มาก)',
    paidPriceLabel: 'คีย์ Paid: ~0.21฿/คลิก ถึง 31 ธ.ค. 2026 → ~0.42฿ ตั้งแต่ 1 ม.ค. 2027',
    speedTag: '⭐ แกะรายละเอียดรูปซับซ้อนได้แม่น เขียน Prompt ละเอียด',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.21฿/คลิก (ราคาโปร) → ~0.42฿ ตั้งแต่ 1 ม.ค. 2027',
    bestFor: 'รูปสินค้าที่มีรายละเอียดเยอะ (ฉลาก เนื้อผ้า ตัวหนังสือบนกล่อง) และอยากได้ Prompt ภาพ/วิดีโอที่ละเอียดที่สุด',
    detail: 'รุ่นใหม่ล่าสุดของตระกูล Flash (2 ก.ย. 2026) • เรตโปร $0.75 / $3.75 ต่อ 1M Tokens ถึง 31 ธ.ค. 2026 แล้วเป็น $1.50 / $7.50 • ตั้งระดับคิด "ต่ำ" ให้ตอบเร็วและประหยัด',
    colorClass: 'bg-violet-50 text-violet-800 border-violet-200',
    menuName: '⭐ Gemini 3.8 Flash',
    freeNote: 'เก่งสุดในตระกูล Flash (โควตาฟรีต่อวันน้อย)',
    paidNote: 'เก่งสุดในตระกูล Flash'
  },
  {
    id: 'gemini-3.6-flash',
    zone: 'standard',
    shortLabel: '🔷 Gemini 3.6 Flash • เก่งรองจาก 3.8 (ฟรี 0฿ | Paid ~0.21฿/คลิก ถึง 31 ธ.ค.)',
    badge: 'Gemini 3.6 Flash • สมดุลเก่ง/เร็ว',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก (โควตาฟรีต่อวันน้อยกว่า Flash-Lite มาก)',
    paidPriceLabel: 'คีย์ Paid: ~0.21฿/คลิก ถึง 31 ธ.ค. 2026 → ~0.42฿ ตั้งแต่ 1 ม.ค. 2027',
    speedTag: '🔷 รุ่นก่อนหน้า 3.8 — โควตาฟรีแยกของตัวเอง ใช้สำรองได้',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.21฿/คลิก (ราคาโปร) → ~0.42฿ ตั้งแต่ 1 ม.ค. 2027',
    bestFor: 'ใช้แทน 3.8 Flash ตอนโควตาฟรีของ 3.8 หมด หรือเมื่ออยากได้งานละเอียดกว่าตระกูล Flash-Lite',
    detail: 'เปิดตัว 21 ก.ค. 2026 • เรตโปร $0.75 / $3.75 ต่อ 1M Tokens ถึง 31 ธ.ค. 2026 แล้วเป็น $1.50 / $7.50 • ตั้งระดับคิด "ต่ำ" ให้ตอบเร็วและประหยัด',
    colorClass: 'bg-blue-50 text-blue-800 border-blue-200',
    menuName: '🔷 Gemini 3.6 Flash',
    freeNote: 'เก่งรองจาก 3.8 (โควตาฟรีต่อวันน้อย)',
    paidNote: 'เก่งรองจาก 3.8'
  },
  {
    id: 'gemini-4-hydrogen',
    zone: 'standard',
    shortLabel: '🧠 Gemini 4 Hydrogen • รุ่นใหม่ Gemini 4 คิดก่อนตอบ (ฟรี 0฿ | Paid ~0.42–0.90฿/คลิก)',
    badge: 'Gemini 4 Hydrogen • รุ่นใหม่ล่าสุด',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก (มีโควตาฟรีของตัวเอง)',
    paidPriceLabel: 'คีย์ Paid: ~0.42–0.90฿/คลิก (แพงกว่า 3.5 Flash-Lite ราว 3.5–7 เท่า)',
    speedTag: '🧠 คิดก่อนตอบ ช้ากว่าตระกูล Flash (ตั้งระดับคิด "ต่ำ" ไว้ให้ตอบเร็วขึ้นแล้ว)',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.42–0.90฿/คลิก ($1.50 / $7.50 ต่อ 1M Tokens รวมค่าคิด)',
    bestFor: 'รุ่นใหม่ของตระกูล Gemini 4 (เปิดตัว 12 พ.ย. 2026) อ่านรูปได้ มีโควตาฟรีแยกต่างหาก — เหมาะเป็นตัวสำรองตอนรุ่นอื่นโควตาหมด หรืออยากลองรุ่นใหม่',
    detail: 'เรตทางการ $1.50 / $7.50 ต่อ 1M Tokens (ราคาขาออกรวมช่วงคิดก่อนตอบ) • แนบรูปหลายรูปอาจใช้เวลานาน • ถ้าเต็ม ระบบสลับไป 3.5 Flash-Lite ให้เอง',
    colorClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    menuName: '🧠 Gemini 4 Hydrogen',
    freeNote: 'รุ่นใหม่ Gemini 4 คิดก่อนตอบ (ช้ากว่า)',
    paidNote: 'รุ่นใหม่ Gemini 4 คิดก่อนตอบ (ช้ากว่า แพงกว่า)'
  },
  {
    id: 'auto-cascade',
    zone: 'standard',
    shortLabel: '🔥 ออโต้สลับโควตาอัจฉริยะ 5 เด้ง (ฟรี 0฿ | Paid ~0.12–0.21฿/คลิก)',
    badge: 'Auto Cascade • สลับสมองอัตโนมัติ',
    freePriceLabel: 'คีย์ฟรี: 0฿/คลิก',
    paidPriceLabel: 'คีย์ Paid: ~0.12–0.21฿/คลิก',
    speedTag: '🔥 พ่วงโควตาฟรีหลายโมเดลต่อกันอัตโนมัติ',
    quotaText: 'คีย์ฟรี 0฿/คลิก | คีย์ Paid ~0.12–0.21฿/คลิก',
    bestFor: 'คนใช้คีย์ฟรีที่อยากเปิดทิ้งไว้ทั้งวัน ระบบไล่หาตัวฉลาดสุดที่ว่างอยู่ในวินาทีนั้นให้อัตโนมัติ',
    detail: 'ไม้ 1: 3.8 Flash ➔ ไม้ 2: 4 Hydrogen ➔ ไม้ 3: 3.5 Flash-Lite ➔ ไม้ 4: 3.6 Flash ➔ ไม้ 5: 3.1 Flash-Lite',
    colorClass: 'bg-rose-50 text-rose-700 border-rose-200'
  },

  // ================= โซนที่ 2: ท่อ VIP เฉพาะคีย์ผูกบัตร Paid (ไม่ต้องแย่งกับสายฟรี 100%!) =================
  {
    id: 'vip-priority-express',
    zone: 'vip_paid',
    shortLabel: '👑 VIP Priority ลัดคิวด่วนพิเศษ • ไม่แย่งใคร (เฉพาะคีย์ Paid ~0.21฿/คลิก)',
    badge: 'VIP Priority Express • ช่องทางด่วนพิเศษ',
    freePriceLabel: 'ต้องใช้คีย์ Paid (สลับฟรีออโต้หากยังไม่ผูกบัตร)',
    paidPriceLabel: 'คีย์ Paid: ~0.12–0.21฿/คลิก (ช่องทางด่วน VIP)',
    speedTag: '👑 ส่งแฟล็ก Priority ลัดคิวสูงสุด ไม่โดนตัดคิวตอนพีค!',
    quotaText: 'เฉพาะคีย์ Paid: ~0.12–0.21฿/คลิก • ท่อด่วนพิเศษไม่แย่งกับสายฟรี',
    bestFor: 'นักเรียนที่ผูกบัตรแล้ว และต้องการทำคลิปช่วงหัวค่ำ 20:00–23:30 น. แบบลื่นหัวแตก ไม่ต้องรอคิวใคร!',
    detail: 'เปิดโหมด Priority Inference ของ Google ส่งตรงเข้าคิวด่วนพิเศษ (หากเป็นคีย์ Tier 1 จะวิ่งเข้า Fast-Track Paid 3.5 Lite ทันที)',
    colorClass: 'bg-amber-50 text-amber-900 border-amber-300'
  },
  {
    id: 'vip-gemini-3.5-flash-lite',
    zone: 'vip_paid',
    shortLabel: '👑 VIP Gemini 3.5 Flash-Lite • ท่อเฉพาะคีย์ Paid (~0.12฿/คลิก)',
    badge: 'VIP 3.5 Flash-Lite • ท่อเฉพาะคีย์ Paid',
    freePriceLabel: 'ต้องใช้คีย์ Paid (สลับสายฟรีออโต้หากยังไม่ผูกบัตร)',
    paidPriceLabel: 'คีย์ Paid: ~0.12฿/คลิก (~84 คลิก = 10฿)',
    speedTag: '👑 ท่อ Paid แยกจากสายฟรี • เรตปกติ ไม่บวกค่า Priority',
    quotaText: 'เฉพาะคีย์ Paid: ~0.12฿/คลิก (~84 คลิก = 10฿)',
    bestFor: 'ใช้ Gemini 3.5 Flash-Lite เป็นตัวหลักบนท่อ Paid ไม่ต้องแย่งโควตากับสายฟรี ราคาถูก ไวพอสำหรับงานสกิลทั่วไปและงานแนบรูปหลายรูป',
    detail: 'ลำดับ: 3.5 Flash-Lite ➔ 3.1 Flash-Lite ➔ 2.5 Flash ➔ 4 Hydrogen • ถ้าใช้คีย์ฟรี ระบบสลับไปท่อไวสายฟรีให้อัตโนมัติ',
    colorClass: 'bg-amber-50 text-amber-900 border-amber-300'
  },
  {
    id: 'vip-gemini-3.1-flash-lite',
    zone: 'vip_paid',
    shortLabel: '👑 VIP Gemini 3.1 Flash-Lite • ท่อเฉพาะคีย์ Paid ถูกสุด (~0.08฿/คลิก)',
    badge: 'VIP 3.1 Flash-Lite • ท่อเฉพาะคีย์ Paid ประหยัดสุด',
    freePriceLabel: 'ต้องใช้คีย์ Paid (สลับสายฟรีออโต้หากยังไม่ผูกบัตร)',
    paidPriceLabel: 'คีย์ Paid: ~0.08฿/คลิก (~126 คลิก = 10฿)',
    speedTag: '👑 ท่อ Paid แยกจากสายฟรี • ถูกที่สุดในโซน VIP',
    quotaText: 'เฉพาะคีย์ Paid: ~0.08฿/คลิก (~126 คลิก = 10฿)',
    bestFor: 'ทำงานปริมาณมากต่อวัน ประหยัดสุดบนท่อ Paid ไม่แย่งโควตากับสายฟรี',
    detail: 'ลำดับ: 3.1 Flash-Lite ➔ 3.5 Flash-Lite ➔ 2.5 Flash ➔ 3.6 Flash • ถ้าใช้คีย์ฟรี ระบบสลับไปท่อไวสายฟรีให้อัตโนมัติ',
    colorClass: 'bg-amber-50 text-amber-900 border-amber-300'
  },
  {
    id: 'gemini-3.1-pro-preview',
    zone: 'vip_paid',
    shortLabel: '💎 Gemini 3.1 Pro • วิเคราะห์ลึกเทพสุด/ไร้คนแย่ง (เฉพาะคีย์ Paid ~0.99฿/คลิก)',
    badge: 'Gemini 3.1 Pro • สมองระดับ Pro VIP',
    freePriceLabel: 'เฉพาะคีย์ Paid เท่านั้น',
    paidPriceLabel: 'คีย์ Paid: ~0.99฿/คลิก (~10 คลิก = 10฿)',
    speedTag: '💎 ท่อปิดเฉพาะคนผูกบัตร ไม่มีสายฟรีมาแย่งเซิร์ฟเวอร์ 100%!',
    quotaText: 'เฉพาะคีย์ Paid: ~0.99฿/คลิก (~10 คลิก = 10฿) • ปลอดคนแย่งคิว',
    bestFor: 'งานปั้นสคริปต์ระดับพรีเมียม สินค้าราคาสูง หรือวิเคราะห์จุดขายเชิงจิตวิทยาที่ต้องการความลึกสูงสุด',
    detail: 'เรตทางการ $2.00 / $12.00 ต่อ 1M Tokens • โมเดลระดับ Pro ที่เปิดเฉพาะบัญชี Paid จึงเสถียรและไม่ชนกับผู้ใช้งานฟรี',
    colorClass: 'bg-amber-50 text-amber-900 border-amber-300'
  },
  {
    id: 'gemini-4-neon',
    zone: 'vip_paid',
    shortLabel: '🏆 Gemini 4 Neon / Carbon • ตัวท็อปสูงสุดของโลก (เฉพาะคีย์ Paid ~1.29฿/คลิก)',
    badge: 'Gemini 4 Neon/Carbon • เรือธงสูงสุด',
    freePriceLabel: 'เฉพาะคีย์ Paid เท่านั้น',
    paidPriceLabel: 'คีย์ Paid: ~1.29฿/คลิก (~8 คลิก = 10฿)',
    speedTag: '🏆 ท่อเรือธง VIP สูงสุดของ Google ไร้สายฟรีแย่งท่อ!',
    quotaText: 'เฉพาะคีย์ Paid: ~1.29฿/คลิก • สมองตัวท็อปสูงสุดของ Google',
    bestFor: 'วางกลยุทธ์ปั้นช่อง (KM17) หรือคิดไอเดียโฆษณาชิ้นเอกด้วยโมเดลที่ฉลาดที่สุดเท่าที่ Google มีในตอนนี้',
    detail: 'เรตทางการ $3.00 / $15.00 ต่อ 1M Tokens • หากคีย์ยังไม่ผูกบัตร ระบบจะสลับลงโหมดฟรีช่วยอัตโนมัติไม่ให้ภาพที่แนบหายค่ะ',
    colorClass: 'bg-amber-50 text-amber-900 border-amber-300'
  }
];

// ✅ เปิดให้เลือกเฉพาะ 2 รุ่นที่ถูกและคุ้มที่สุด (ไม่ขึ้นราคาปี 2027) — อยากเปิดรุ่นอื่นเพิ่ม ให้ใส่ id ในรายการนี้
// 🟢 เมนูคีย์ฟรี: ทุกรุ่น 0฿ (เรียงจากใช้บ่อย/โควตาเยอะ → ตัวสำรอง)
const FREE_MENU_IDS = ['auto-free-hunt', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemma-4-31b-it'];
// 💳 เมนูคีย์ Paid: เรียงจากถูก → แพง (ไม่มี Gemma เพราะ Google ไม่เปิดแบบเสียเงิน)
const PAID_MENU_IDS = ['auto-free-hunt', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen'];
const VISIBLE_MODEL_IDS = Array.from(new Set([...FREE_MENU_IDS, ...PAID_MENU_IDS]));
const MODEL_CATALOG_GUIDE = VISIBLE_MODEL_IDS.map((id) => ALL_MODEL_CATALOG_GUIDE.find((m) => m.id === id)).filter(Boolean);
const pickCatalog = (ids) => ids.map((id) => ALL_MODEL_CATALOG_GUIDE.find((m) => m.id === id)).filter(Boolean);
const FREE_MENU_MODELS = pickCatalog(FREE_MENU_IDS);
const PAID_MENU_MODELS = pickCatalog(PAID_MENU_IDS);
function getMenuModels(keyTier) {
  return keyTier === 'paid' ? PAID_MENU_MODELS : FREE_MENU_MODELS;
}

// ราคาต่อคลิกของคีย์ Paid ที่แสดงในเมนู (คำนวณจากเรตปัจจุบัน → หลัง 1 ม.ค. 2027 ตัวเลขเปลี่ยนเอง)
function getPaidPriceText(m) {
  if (!m) return '';
  if (m.id === 'auto-free-hunt') return 'ปกติ ~0.08–0.16฿/คลิก (ถ้ารุ่นถูกเต็มหมด อาจใช้รุ่นที่แพงกว่า — แจ้งราคาจริงใต้คำตอบ)';
  if (m.id === 'gemini-4-hydrogen') return '~0.42–0.90฿/คลิก (รวมค่าคิดก่อนตอบ)';
  if (FREE_ONLY_MODELS.has(m.id)) return 'ใช้ได้เฉพาะคีย์ฟรี';
  const est = estimateClickBaht(m.id);
  if (est === null) return m.paidPriceLabel.replace('คีย์ Paid: ', '');
  const promo = MODEL_RATE_USD[m.id] && MODEL_RATE_USD[m.id].length === 4 && Date.now() < PROMO_END_MS;
  return `~${formatBaht(est)}/คลิก${promo ? ' (ราคาโปรถึง 31 ธ.ค. 2026 แล้วเป็น 2 เท่า)' : ''}`;
}

function getMenuOptionLabel(m, keyTier) {
  if (!m) return '';
  const name = m.menuName || m.badge;
  if (keyTier === 'paid') {
    const price = m.id === 'auto-free-hunt' ? '~0.08–0.16฿/คลิก' : getPaidPriceText(m).replace(/ \(.*\)$/, '');
    return `${name} • ${price}${m.paidNote ? ` • ${m.paidNote}` : ''}`;
  }
  return `${name} • 0฿${m.freeNote ? ` • ${m.freeNote}` : ''}`;
}

const ACTUAL_MODEL_PAID_BAHT = {
  'gemini-3.1-flash-lite': '~0.08฿',
  'gemini-3.5-flash-lite': '~0.12฿',
  'gemini-2.5-flash': '~0.12฿',
  'gemini-2.5-flash-lite': '~0.05฿',
  'gemini-3.8-flash': '~0.21฿',
  'gemini-3.8-flash-preview': '~0.21฿',
  'gemini-3.6-flash': '~0.21฿',
  'gemini-3-flash-preview': '~0.21฿',
  'gemini-3-flash': '~0.21฿',
  'gemini-4-hydrogen': '~0.42฿',
  'gemini-3.1-pro-preview': '~0.99฿',
  'gemini-4-carbon': '~0.95฿',
  'gemini-4-argon': '~0.95฿',
  'gemini-4-neon': '~1.29฿'
};

function getModelDisplayLabel(modelId) {
  if (!modelId) return '';
  if (modelId === 'gemini-3.5-flash-lite' || modelId === 'gemini-3.5-flash-lite-preview') return 'Gemini 3.5 Flash-Lite';
  if (modelId === 'gemini-3.1-flash-lite' || modelId === 'gemini-3.1-flash-lite-preview') return 'Gemini 3.1 Flash-Lite';
  if (modelId === 'gemini-3.8-flash' || modelId === 'gemini-3.8-flash-preview') return 'Gemini 3.8 Flash';
  if (modelId === 'gemini-3.6-flash' || modelId === 'gemini-3.6-flash-preview') return 'Gemini 3.6 Flash';
  if (modelId === 'gemini-4-hydrogen') return 'Gemini 4 Hydrogen';
  if (modelId === 'gemini-3.1-pro-preview') return 'Gemini 3.1 Pro VIP';
  if (modelId === 'gemini-4-neon') return 'Gemini 4 Neon VIP';
  if (modelId === 'gemini-4-carbon') return 'Gemini 4 Carbon VIP';
  if (modelId === 'gemini-4-argon') return 'Gemini 4 Argon VIP';
  if (modelId === 'gemini-3-flash-preview' || modelId === 'gemini-3-flash') return 'Gemini 3 Flash';
  if (modelId === 'gemini-2.5-flash') return 'Gemini 2.5 Flash';
  if (modelId === 'gemini-2.5-flash-lite') return 'Gemini 2.5 Flash-Lite';
  if (modelId === 'gemini-3.5-flash') return 'Gemini 3.5 Flash';
  if (modelId === 'gemma-4-31b-it') return 'Gemma 4 (31B)';
  if (modelId === 'gemma-4-26b-a4b-it') return 'Gemma 4 (26B)';
  if (modelId === 'gemini-flash-latest') return 'Gemini Flash';
  if (modelId === 'gemini-flash-lite-latest') return 'Gemini Flash-Lite';
  const found = MODEL_CATALOG_GUIDE.find((m) => m.id === modelId);
  if (found) return found.badge.split('•')[0].trim();
  return modelId;
}

// 💰 ราคาโดยประมาณต่อ 1 คลิก (คำนวณจากเรต Google ต่อ 1M tokens: input ~3,200 + output ~1,000 tokens, 1 USD ≈ 34.5 บาท)
// 3.8 Flash / 3.6 Flash เป็นเรตโปรโมชันถึง 31 ธ.ค. 2026 แล้วขึ้นเป็น 2 เท่าตั้งแต่ 1 ม.ค. 2027 (ระบบเปลี่ยนตัวเลขให้อัตโนมัติ)
const MODEL_RATE_USD = {
  'gemini-3.1-flash-lite': [0.25, 1.5],
  'gemini-3.5-flash-lite': [0.3, 2.5],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-flash-lite': [0.1, 0.4],
  'gemini-3.8-flash': [0.75, 3.75, 1.5, 7.5],
  'gemini-3.8-flash-preview': [0.75, 3.75, 1.5, 7.5],
  'gemini-3.6-flash': [0.75, 3.75, 1.5, 7.5],
  'gemini-3-flash-preview': [0.5, 3.0],
  'gemini-3-flash': [0.5, 3.0],
  'gemini-3.5-flash': [1.5, 9.0],
  'gemini-4-hydrogen': [1.5, 7.5]
};
const PROMO_END_MS = Date.UTC(2026, 11, 31, 17, 0, 0); // 1 ม.ค. 2027 00:00 น. เวลาไทย
const PRIORITY_MULTIPLIER = 1.8; // ท่อ Priority ของ Google แพงกว่าเรตปกติราว 1.8 เท่า

function estimateClickBaht(modelId, priorityUsed = false) {
  const r = MODEL_RATE_USD[modelId];
  if (!r) return null;
  const afterPromo = Date.now() >= PROMO_END_MS && r.length === 4;
  const inRate = afterPromo ? r[2] : r[0];
  const outRate = afterPromo ? r[3] : r[1];
  let usd = (3200 * inRate + 1000 * outRate) / 1e6;
  if (priorityUsed) usd *= PRIORITY_MULTIPLIER;
  return usd * 34.5;
}

// Gemma 4 มีเฉพาะแบบฟรี (Google ไม่เปิดแบบเสียเงิน)
const FREE_ONLY_MODELS = new Set(['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);

// 💰 ราคาจริงของคำตอบนี้ คิดจากจำนวนโทเค็นที่ Google รายงานกลับมา (ขาเข้า + ขาออก + ช่วงคิดก่อนตอบ)
function computeActualBaht(modelId, usage, priorityUsed = false) {
  const r = MODEL_RATE_USD[modelId];
  if (!r || !usage || !(usage.in || usage.out)) return null;
  const afterPromo = Date.now() >= PROMO_END_MS && r.length === 4;
  const inRate = afterPromo ? r[2] : r[0];
  const outRate = afterPromo ? r[3] : r[1];
  let usd = ((usage.in || 0) * inRate + ((usage.out || 0) + (usage.think || 0)) * outRate) / 1e6;
  if (priorityUsed) usd *= PRIORITY_MULTIPLIER;
  return usd * 34.5;
}

function formatBaht(baht) {
  if (baht === null || baht === undefined) return '';
  return baht < 0.01 ? '<0.01฿' : `${baht.toFixed(2)}฿`;
}

function getEstimatedClickCostBadge(modelId, keyTier, priorityUsed = false, usage = null) {
  const actual = computeActualBaht(modelId, usage, priorityUsed);
  const estimate = estimateClickBaht(modelId, priorityUsed);
  if (keyTier !== 'paid') {
    if (FREE_ONLY_MODELS.has(modelId)) return '0฿ (คีย์ฟรี • รุ่นนี้ไม่มีแบบเสียเงิน)';
    const paidEquiv = actual ?? estimate;
    return paidEquiv !== null ? `0฿ (คีย์ฟรี) • ถ้าเป็นคีย์ Paid ≈${formatBaht(paidEquiv)}` : '0฿ (คีย์ฟรี)';
  }
  if (FREE_ONLY_MODELS.has(modelId)) return '0฿ (รุ่นนี้ใช้ฟรีเท่านั้น)';
  if (actual !== null) {
    return `ราคาคำตอบนี้ ≈${formatBaht(actual)}${priorityUsed ? ' (Priority VIP)' : ''}`;
  }
  if (estimate !== null) {
    return `~${formatBaht(estimate)}/คลิก (ประมาณ)${priorityUsed ? ' (Priority VIP)' : ''}`;
  }
  const base = ACTUAL_MODEL_PAID_BAHT[modelId] || '~0.12฿';
  return `${base}/คลิก (ประมาณ)`;
}

// ============================================================================
// 1. ICON HELPER & UTILITIES
// ============================================================================
const ICON_MAP = {
  ShoppingBag,
  Flame,
  HeartPulse,
  Skull,
  Smile,
  Warehouse,
  Boxes,
  Utensils,
  Sparkles,
  Shirt,
  Wand2,
  MessageSquare,
  Store,
  Home,
  Film,
  Compass,
  Video
};

function SkillIcon({ name, className = 'w-4 h-4' }) {
  const IconComp = ICON_MAP[name] || Sparkles;
  return <IconComp className={className} />;
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
}

// ------------------------- ประวัติแชทบน Cloud (เก็บเฉพาะข้อความ) -------------------------
function newConvId() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  } catch (_) {}
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function fmtAgo(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (!ts || diff < 0) return '';
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชม.ที่แล้ว`;
  const d = new Date(ts);
  return `${d.getDate()}/${d.getMonth() + 1} ${formatTime(d)}`;
}

function makeConvTitle(skill, firstUserMsg) {
  if (!firstUserMsg || firstUserMsg.autoText) {
    return `[${skill.code}] รูปสินค้า • ${firstUserMsg?.timestamp || formatTime()}`;
  }
  const lines = String(firstUserMsg.text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('📌'));
  let first = (lines[0] || '').replace(/^-\s*[^:]{1,40}:\s*/, '').replace(/\s+/g, ' ').slice(0, 40);
  if (!first) first = `แชทใหม่ ${formatTime()}`;
  return `[${skill.code}] ${first}`;
}

function sortHistoryList(list) {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

function maskApiKey(k) {
  if (!k || k.length < 12) return 'ยังไม่ได้ผูกคีย์ส่วนตัว';
  return `${k.slice(0, 6)}••••${k.slice(-4)}`;
}

function copyToClipboardSafe(text, onSuccess, onError) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) {
      onSuccess?.();
      return;
    }
  } catch (_) {}

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => onSuccess?.()).catch(() => onError?.());
  } else {
    onError?.();
  }
}

const MAX_ATTACHED_IMAGES = 10;
const SAFE_TOTAL_BASE64_BUDGET = 2200000; // คุมงบรวมทั้ง 10 รูปไม่เกิน ~2.2 MB Base64 (~1.6 MB JPEG) ส่งไวปรู๊ด ไม่ติดลิมิต Vercel 100%!

// วาดรูปลง Canvas ตามขนาดและสีพื้นที่กำหนด
function renderImageToCanvas(img, maxDim, bg) {
  let width = img.naturalWidth || img.width || 800;
  let height = img.naturalHeight || img.height || 800;
  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.max(1, Math.round((height * maxDim) / width));
      width = maxDim;
    } else {
      width = Math.max(1, Math.round((width * maxDim) / height));
      height = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  try {
    ctx.drawImage(img, 0, 0, width, height);
  } catch (_) {}
  return canvas;
}

// เช็กว่าภาพที่วาดออกมา "สีเดียวทั้งภาพ" (ว่างเปล่า) หรือไม่
// เกิดได้เมื่อ (1) PNG โปร่งใสมีเนื้อหาสีขาวแล้วถูกวางบนพื้นขาว (2) มือถือถอดรหัสรูปใหญ่มากไม่ไหวจึงได้ภาพขาว
function canvasLooksBlank(canvas) {
  try {
    const t = document.createElement('canvas');
    t.width = 24;
    t.height = 24;
    const c = t.getContext('2d', { willReadFrequently: true });
    c.drawImage(canvas, 0, 0, 24, 24);
    const d = c.getImageData(0, 0, 24, 24).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (lum < min) min = lum;
      if (lum > max) max = lum;
    }
    return max - min < 6;
  } catch (_) {
    return false;
  }
}

function releaseCanvas(canvas) {
  // ล้างหน่วยความจำ Canvas ทันที ป้องกัน Safari บน iPad/iPhone เมมเต็มเวลาแนบ 10 รูปพร้อมกัน
  canvas.width = 1;
  canvas.height = 1;
}

function encodeCanvasUnderCap(img, initialMaxDim, maxDataUrlChars, initialQuality = 0.78) {
  let curMaxDim = initialMaxDim;
  let quality = initialQuality;
  let bestUrl = '';
  let bg = '#FFFFFF';

  // ย่อทั้งคุณภาพและขนาดพิกเซลลงทีละขั้นจนกว่าจะอยู่ในงบที่กำหนด 100% (ไม่มีหลุดเพดานแม้เป็นภาพแคปหน้าจอยาวหรือภาพรายละเอียดแน่น!)
  for (let round = 0; round < 5; round++) {
    let canvas = renderImageToCanvas(img, curMaxDim, bg);

    // 🛟 กันภาพขาวโพลน: ถ้าวาดแล้วได้ภาพสีเดียว ลองพื้นดำ (กรณี PNG โปร่งใสเนื้อหาสีขาว) แล้วลองลดขนาดลง (กรณีมือถือถอดรหัสรูปใหญ่ไม่ไหว)
    if (round === 0 && canvasLooksBlank(canvas)) {
      const dark = renderImageToCanvas(img, curMaxDim, '#000000');
      if (!canvasLooksBlank(dark)) {
        releaseCanvas(canvas);
        canvas = dark;
        bg = '#000000';
      } else {
        releaseCanvas(dark);
        const smaller = renderImageToCanvas(img, Math.min(curMaxDim, 960), '#FFFFFF');
        if (!canvasLooksBlank(smaller)) {
          releaseCanvas(canvas);
          canvas = smaller;
          curMaxDim = Math.min(curMaxDim, 960);
        } else {
          releaseCanvas(smaller);
        }
      }
    }

    let q = quality;
    bestUrl = canvas.toDataURL('image/jpeg', q);
    while (bestUrl.length > maxDataUrlChars && q > 0.46) {
      q -= 0.08;
      bestUrl = canvas.toDataURL('image/jpeg', q);
    }

    releaseCanvas(canvas);

    if (bestUrl.length <= maxDataUrlChars) {
      return bestUrl;
    }

    curMaxDim = Math.max(540, Math.round(curMaxDim * 0.8));
    quality = Math.max(0.56, quality - 0.06);
  }

  return bestUrl;
}

// โหลดรูปให้ "ถอดรหัสเสร็จจริง" ก่อนวาดลง Canvas (มือถือ Android บางรุ่น onload มาก่อนถอดรหัสเสร็จ → วาดได้ภาพขาว)
function loadDecodedImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('decode-failed'));
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') await img.decode();
      } catch (_) {}
      resolve(img);
    };
    img.src = src;
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(new Error('read-failed'));
    fr.readAsDataURL(file);
  });
}

// ตรวจผลลัพธ์สุดท้าย: ถอดรหัส dataURL ที่ได้กลับมาแล้วดูว่าเป็นภาพขาวโพลนหรือไม่
async function dataUrlLooksBlank(url) {
  try {
    const im = await loadDecodedImage(url);
    const c = document.createElement('canvas');
    c.width = im.naturalWidth || 1;
    c.height = im.naturalHeight || 1;
    const ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0);
    const blank = canvasLooksBlank(c);
    releaseCanvas(c);
    return blank;
  } catch (_) {
    return false;
  }
}

async function compressImageFile(file, expectedTotalCount = 1) {
  // 1–3 รูป: 1120px | 4–6 รูป: 920px | 7–10 รูป: 820px
  const targetDim = expectedTotalCount >= 7 ? 820 : expectedTotalCount >= 4 ? 920 : 1120;
  const perImgCap = expectedTotalCount >= 7 ? 215000 : expectedTotalCount >= 4 ? 320000 : 550000;
  const startQuality = expectedTotalCount >= 7 ? 0.74 : 0.8;

  // ลำดับวิธีถอดรหัสรูป: ถ้าวิธีแรกได้ภาพขาว/พัง จะลองวิธีถัดไปอัตโนมัติ
  const strategies = [
    async () => {
      const objectUrl = URL.createObjectURL(file);
      try {
        return await loadDecodedImage(objectUrl);
      } finally {
        setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
      }
    },
    async () => loadDecodedImage(await readFileAsDataUrl(file)),
    async () => {
      if (typeof createImageBitmap !== 'function') throw new Error('no-bitmap');
      const bmp = await createImageBitmap(file);
      const c = document.createElement('canvas');
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      c.width = Math.max(1, Math.round(bmp.width * scale));
      c.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      try { bmp.close && bmp.close(); } catch (_) {}
      return loadDecodedImage(c.toDataURL('image/png'));
    }
  ];

  let lastUrl = '';
  let sawDecoded = false;
  for (const strat of strategies) {
    try {
      const img = await strat();
      sawDecoded = true;
      const previewUrl = encodeCanvasUnderCap(img, targetDim, perImgCap, startQuality);
      if (!previewUrl || !previewUrl.split(',')[1]) continue;
      lastUrl = previewUrl;
      if (await dataUrlLooksBlank(previewUrl)) continue;
      return {
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name || 'image.jpg',
        mimeType: 'image/jpeg',
        data: previewUrl.split(',')[1],
        previewUrl
      };
    } catch (_) {
      // ลองวิธีถัดไป
    }
  }

  if (lastUrl) {
    // ทุกวิธีได้ภาพสีเดียว (อาจเป็นรูปสีล้วนจริง ๆ) → ใช้ผลล่าสุดต่อ
    return {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name || 'image.jpg',
      mimeType: 'image/jpeg',
      data: lastUrl.split(',')[1],
      previewUrl: lastUrl
    };
  }
  throw new Error(
    sawDecoded
      ? 'บีบอัดรูปภาพไม่สำเร็จ กรุณาลองรูปอื่นนะคะ'
      : `ไฟล์ ${file.name || 'รูปภาพ'} ไม่รองรับ (กรุณาใช้ไฟล์ JPG, PNG หรือ WebP ค่ะ)`
  );
}

// บีบอัดซ้ำให้อัตโนมัติ 100% กรณีผู้ใช้ทยอยแนบรูปทีละใบจนรวมเป็น 5–10 รูป
async function shrinkDataUrlToCap(dataUrl, maxChars = 215000) {
  if (!dataUrl || dataUrl.length <= maxChars) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      try {
        const shrunk = encodeCanvasUnderCap(img, 800, maxChars, 0.72);
        resolve(shrunk || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });
}

// ============================================================================
// 2. COPY-FRIENDLY DARK CODE CARD & MARKDOWN RENDERER
// ============================================================================
function detectCodeCardLabel(content, lang) {
  const sample = `${content.slice(0, 280)} ${lang || ''}`.toUpperCase();
  if (sample.includes('OMNI FLASH')) return 'OMNI FLASH PROMPT';
  if (
    sample.includes('VOICEOVER') ||
    sample.includes('VOICE-OVER') ||
    sample.includes('THAI VOICE') ||
    sample.includes('รวมบทพูด') ||
    sample.includes('VIDEO PROMPT') ||
    sample.includes('TEXT PROMPT:')
  ) {
    return 'VIDEO PROMPT (คำสั่งสร้างวิดีโอ)';
  }
  if (
    sample.includes('IMAGE PROMPT') ||
    sample.includes('--AR 9:16') ||
    sample.includes('PORTRAIT 9:16') ||
    sample.includes('3D PIXAR') ||
    sample.includes('AUTHENTIC THAI SMARTPHONE')
  ) {
    return 'IMAGE PROMPT (คำสั่งสร้างภาพ)';
  }
  if (sample.includes('BLUEPRINT') || sample.includes('BUYER')) {
    return 'CHANNEL BLUEPRINT (พิมพ์เขียวช่อง)';
  }
  if (sample.includes('#') && content.length < 480) {
    return 'CAPTION & HASHTAGS';
  }
  if (content.length < 380 && !/[A-Za-z]{12,}/.test(content)) {
    return 'บทพูด / ข้อความพร้อมคัดลอก';
  }
  return 'PROMPT พร้อมคัดลอก';
}

function CopyableCodeCard({ code, lang, onToast }) {
  const [copied, setCopied] = useState(false);
  const label = detectCodeCardLabel(code, lang);

  const handleCopy = () => {
    copyToClipboardSafe(
      String(code || '').trim(),
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      },
      () => onToast?.('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาลากคลุมข้อความเพื่อคัดลอกค่ะ', 'warning')
    );
  };

  return (
    <div className="my-3.5 rounded-2xl overflow-hidden border border-slate-700/90 bg-slate-900 text-slate-100 shadow-lg">
      <div className="px-3.5 sm:px-4 py-2.5 bg-slate-800/95 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-amber-300 tracking-wide flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{label}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-sm ${
            copied
              ? 'bg-emerald-500 text-white'
              : 'bg-gradient-to-r from-rose-500 to-violet-600 hover:from-rose-600 hover:to-violet-700 text-white'
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 shrink-0" />
              <span>✅ คัดลอกแล้ว!</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>📋 คัดลอกคำสั่ง (Copy)</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 text-xs sm:text-sm text-slate-100 font-mono whitespace-pre-wrap break-words leading-relaxed overflow-x-auto select-all">
        {code}
      </pre>
    </div>
  );
}

function renderInlineFormatting(text, keyPrefix) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${i}`}
          className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-100 font-mono text-[0.88em]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${i}`}>{tok}</React.Fragment>;
  });
}

function MarkdownTextSegment({ text }) {
  const lines = text.split('\n');
  const elements = [];
  let listItems = [];
  let listOrdered = false;
  let tableRows = [];

  const flushList = (key) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      elements.push(
        <ol key={`ol-${key}`} className="list-decimal pl-5 my-2 space-y-1 text-slate-700 leading-relaxed">
          {listItems}
        </ol>
      );
    } else {
      elements.push(
        <ul key={`ul-${key}`} className="list-disc pl-5 my-2 space-y-1 text-slate-700 leading-relaxed">
          {listItems}
        </ul>
      );
    }
    listItems = [];
  };

  const flushTable = (key) => {
    if (tableRows.length === 0) return;
    const dataRows = tableRows.filter((r) => !/^\|?[\s:-]+\|[\s|:-]*$/.test(r.trim()));
    if (dataRows.length > 0) {
      elements.push(
        <div key={`tbl-${key}`} className="my-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-xs sm:text-sm divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                {dataRows[0]
                  .replace(/^\||\|$/g, '')
                  .split('|')
                  .map((cell, ci) => (
                    <th key={ci} className="px-3 py-2 text-left font-semibold text-slate-700">
                      {renderInlineFormatting(cell.trim(), `th-${key}-${ci}`)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {dataRows.slice(1).map((row, ri) => (
                <tr key={ri}>
                  {row
                    .replace(/^\||\|$/g, '')
                    .split('|')
                    .map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-slate-600 align-top">
                        {renderInlineFormatting(cell.trim(), `td-${key}-${ri}-${ci}`)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    tableRows = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      flushList(idx);
      tableRows.push(trimmed);
      return;
    } else if (tableRows.length > 0) {
      flushTable(idx);
    }

    if (!trimmed) {
      flushList(idx);
      return;
    }

    if (/^(-{3,}|\*{3,}|_{3,}|━{3,}|─{3,})$/.test(trimmed)) {
      flushList(idx);
      elements.push(<hr key={`hr-${idx}`} className="my-3.5 border-slate-200" />);
      return;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flushList(idx);
      const level = hMatch[1].length;
      const content = renderInlineFormatting(hMatch[2], `h-${idx}`);
      if (level <= 2) {
        elements.push(
          <h3 key={`h-${idx}`} className="font-bold text-sm sm:text-base text-rose-700 mt-4 mb-1.5 flex items-center gap-2">
            <span className="w-1.5 h-4 rounded-full bg-rose-500 shrink-0" />
            <span>{content}</span>
          </h3>
        );
      } else {
        elements.push(
          <h4 key={`h-${idx}`} className="font-semibold text-sm sm:text-base text-indigo-700 mt-3 mb-1">
            {content}
          </h4>
        );
      }
      return;
    }

    if (trimmed.startsWith('>')) {
      flushList(idx);
      elements.push(
        <blockquote
          key={`bq-${idx}`}
          className="my-2.5 pl-3.5 pr-3 py-2 border-l-4 border-rose-500 bg-rose-50/70 rounded-r-xl text-slate-700 text-sm"
        >
          {renderInlineFormatting(trimmed.replace(/^>\s?/, ''), `bq-${idx}`)}
        </blockquote>
      );
      return;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push(<li key={`li-${idx}`}>{renderInlineFormatting(ulMatch[1], `ul-${idx}`)}</li>);
      return;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (!listOrdered && listItems.length > 0) flushList(idx);
      listOrdered = true;
      listItems.push(<li key={`li-${idx}`}>{renderInlineFormatting(olMatch[1], `ol-${idx}`)}</li>);
      return;
    }

    flushList(idx);
    elements.push(
      <p key={`p-${idx}`} className="my-1.5 leading-relaxed text-slate-700">
        {renderInlineFormatting(rawLine, `p-${idx}`)}
      </p>
    );
  });

  flushList('end');
  flushTable('end');

  return <>{elements}</>;
}

function RichMessageRenderer({ markdown, onToast }) {
  const normalized = String(markdown || '').replace(/\r\n/g, '\n');
  const segments = [];
  const fenceRegex = /```([^\n`]*)\n([\s\S]*?)(?:```|$)/g;
  let lastIdx = 0;
  let match;

  while ((match = fenceRegex.exec(normalized)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', content: normalized.slice(lastIdx, match.index) });
    }
    segments.push({
      type: 'code',
      lang: (match[1] || '').trim(),
      content: match[2].replace(/\n$/, '')
    });
    lastIdx = fenceRegex.lastIndex;
  }
  if (lastIdx < normalized.length) {
    segments.push({ type: 'text', content: normalized.slice(lastIdx) });
  }

  return (
    <div className="text-sm sm:text-[15px] break-words">
      {segments.map((seg, i) =>
        seg.type === 'code' ? (
          <CopyableCodeCard key={i} code={seg.content} lang={seg.lang} onToast={onToast} />
        ) : (
          <MarkdownTextSegment key={i} text={seg.content} />
        )
      )}
    </div>
  );
}

// ============================================================================
// 3. MAIN STUDIO APPLICATION (AUTH GATE + STUDENT GEMINI KEY + 19 SKILLS)
// ============================================================================
export default function App() {
  // Authentication & Student BYOK States
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [studentProfile, setStudentProfile] = useState({ name: '', cohort: '', code: '' });
  // 🔒 กันรหัสหลุดจากการแคปหน้าจอ: แอดมินไม่โชว์รหัสเลย, นักเรียนโชว์แบบปิดบังบางส่วน
  const isAdminProfile = studentProfile.cohort === 'ผู้ดูแลระบบ';
  const shownCode = (() => {
    const c = String(studentProfile.code || '');
    if (!c || isAdminProfile) return '';
    return c.length <= 6 ? '••••' : `${c.slice(0, 2)}••••${c.slice(-2)}`;
  })();
  const [requiresStudentKey, setRequiresStudentKey] = useState(true);

  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(true);

  const [studentApiKey, setStudentApiKey] = useState(() => {
    try {
      return (localStorage.getItem(STORAGE_STUDENT_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  });
  const [studentKeyTier, setStudentKeyTier] = useState(() => {
    try {
      return (localStorage.getItem(STORAGE_STUDENT_KEY_TIER) || '').trim();
    } catch (_) {
      return '';
    }
  });
  const [recheckingTier, setRecheckingTier] = useState(false);
  const [loginKeyInput, setLoginKeyInput] = useState(() => {
    try {
      return (localStorage.getItem(STORAGE_STUDENT_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  });
  const [showKeyText, setShowKeyText] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showGuideStepsOnLogin, setShowGuideStepsOnLogin] = useState(false);

  // Studio States
  const [activeSkillId, setActiveSkillId] = useState('km1');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  // แบนเนอร์ข้อมูล Skill/โมเดล: จอคอมเปิดไว้ตอนเริ่ม, มือถือพับเก็บ — กดปุ่มสลับได้ทุกหน้าจอ
  const [bannerOpen, setBannerOpen] = useState(() => {
    try {
      return window.matchMedia('(min-width: 1024px)').matches;
    } catch (e) {
      return false;
    }
  });
  // ประวัติแชทย้อนหลัง (ซิงก์ข้ามอุปกรณ์ตามรหัสนักเรียน)
  const [sidebarTab, setSidebarTab] = useState('skills');
  const [historyList, setHistoryList] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyDisabled, setHistoryDisabled] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyLimits, setHistoryLimits] = useState({ keep: 25, maxPinned: 5 });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [convIds, setConvIds] = useState({}); // skillId -> id แชทบน Cloud ที่กำลังเปิดอยู่
  const convIdsRef = useRef({});
  const syncedRef = useRef(new Set()); // `${convId}:${msgId}` ที่บันทึกขึ้น Cloud แล้ว
  const historyDisabledRef = useRef(false);
  const [preferredModel, setPreferredModel] = useState('auto-free-hunt');
  // เปลี่ยนประเภทคีย์ (ฟรี ↔ Paid) แล้วรุ่นที่เลือกไว้ไม่มีในเมนูใหม่ → กลับไปโหมดอัตโนมัติ
  useEffect(() => {
    const ids = getMenuModels(studentKeyTier).map((m) => m.id);
    if (!ids.includes(preferredModel)) setPreferredModel('auto-free-hunt');
  }, [studentKeyTier, preferredModel]);
  const [modelGuideModalOpen, setModelGuideModalOpen] = useState(false);

  const [chatHistories, setChatHistories] = useState(() => {
    const initial = {};
    SKILLS_CONFIG.forEach((skill) => {
      initial[skill.id] = [
        {
          id: `welcome-${skill.id}`,
          role: 'model',
          text: skill.welcomeMessage,
          isWelcome: true,
          timestamp: formatTime()
        }
      ];
    });
    return initial;
  });

  const [quickFieldValues, setQuickFieldValues] = useState(() => {
    const initial = {};
    SKILLS_CONFIG.forEach((s) => {
      initial[s.id] = {};
    });
    return initial;
  });

  const [quickFieldsOpen, setQuickFieldsOpen] = useState(false);
  const [userInput, setUserInput] = useState('');
  const [pendingImages, setPendingImages] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadingStepText, setLoadingStepText] = useState('กำลังวิเคราะห์ข้อมูลตามสูตรครูเมย์...');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Modals & UI feedback states
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [modalKeyDraft, setModalKeyDraft] = useState('');
  const [modalVerifying, setModalVerifying] = useState(false);
  const [modalKeyError, setModalKeyError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [copiedMsgId, setCopiedMsgId] = useState(null);

  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const dragCounterRef = useRef(0);

  const activeSkill = SKILLS_CONFIG.find((s) => s.id === activeSkillId) || SKILLS_CONFIG[0];
  const currentHistory = chatHistories[activeSkill.id] || [];
  const currentQuickValues = quickFieldValues[activeSkill.id] || {};
  const filledQuickCount = Object.values(currentQuickValues).filter(
    (v) => String(v || '').trim() !== ''
  ).length;

  const addToast = useCallback((message, type = 'info') => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Deter casual DevTools / View-source shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const k = (e.key || '').toUpperCase();
      if (
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(k)) ||
        (e.metaKey && e.altKey && ['I', 'J', 'C'].includes(k)) ||
        ((e.ctrlKey || e.metaKey) && k === 'U')
      ) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Check existing HttpOnly cookie session on page load
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json();
        setIsAuthenticated(Boolean(data.authenticated));
        if (data.authenticated) {
          setStudentProfile({
            name: data.studentName || 'นักเรียนครูเมย์',
            cohort: data.cohort || '',
            code: data.code || ''
          });
        } else if (data.reason === 'KICKED_NEW_DEVICE' || data.reason === 'CODE_SUSPENDED') {
          setAuthError(
            data.message ||
              'มีการสลับไปเข้าใช้งานรหัสนี้บนอุปกรณ์อื่น เครื่องเดิมจึงออกจากระบบอัตโนมัติค่ะ (สามารถกรอกรหัสเพื่อดึงสิทธิ์กลับมาใช้งานที่เครื่องนี้ต่อได้ทันทีค่ะ)'
          );
        }
        setRequiresStudentKey(data.requiresStudentKey !== false);
      } catch (_) {
        setIsAuthenticated(false);
      } finally {
        setAuthChecking(false);
      }
    })();
  }, []);

  // ซิงก์ป้ายสถานะคีย์ (Free / Paid) อัตโนมัติสำหรับคีย์เดิมที่เคยบันทึกไว้ในเครื่อง (ทำเงียบๆ ครั้งเดียว)
  const refreshKeyTierStatus = useCallback(
    async (targetKey, showSuccessToast = false) => {
      const k = (targetKey || studentApiKey || '').trim();
      if (!k) return;
      setRecheckingTier(true);
      try {
        const res = await fetch('/api/verify-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentApiKey: k })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok && data.keyTier) {
          setStudentKeyTier(data.keyTier);
          try {
            localStorage.setItem(STORAGE_STUDENT_KEY_TIER, data.keyTier);
          } catch (_) {}
          if (showSuccessToast) {
            addToast(
              data.keyTier === 'paid'
                ? '👑 ตรวจสอบแล้ว: คีย์ของคุณเป็นแบบ Paid (ท่อความเร็วสูง VIP) ค่ะ!'
                : '🟢 ตรวจสอบแล้ว: คีย์ของคุณเป็นแบบ Free (ใช้งานฟรี 0 บาท) ค่ะ!',
              'success'
            );
          }
        }
      } catch (_) {
      } finally {
        setRecheckingTier(false);
      }
    },
    [studentApiKey, addToast]
  );

  useEffect(() => {
    if (isAuthenticated && studentApiKey && !studentKeyTier) {
      refreshKeyTierStatus(studentApiKey, false);
    }
  }, [isAuthenticated, studentApiKey, studentKeyTier, refreshKeyTierStatus]);

  // Live Single-Device Guard: ตรวจเช็กอัตโนมัติทุก 2 นาที และเมื่อสลับกลับมาเปิดหน้าจอ หากมีเครื่องอื่นแย่งล็อกอินจะดีดออกทันที!
  useEffect(() => {
    if (!isAuthenticated) return;

    // ประหยัด CPU เซิร์ฟเวอร์: เช็กอัตโนมัติทุก 2 นาที ส่วนตอนสลับกลับมาหน้าจอจะเช็กได้ไม่เกิน 1 ครั้งต่อ 45 วินาที
    // (การกดสร้างงาน/เปิดประวัติ ยังตรวจสิทธิ์และเตะเครื่องเก่าทันทีที่ฝั่งเซิร์ฟเวอร์เหมือนเดิม)
    const AUTO_CHECK_MS = 120000;
    const FOCUS_MIN_GAP_MS = 45000;
    let lastCheckAt = Date.now();
    let inFlight = false;

    const verifyStillActiveDevice = async (force = false) => {
      if (document.visibilityState === 'hidden') return;
      if (inFlight) return;
      if (force !== true && Date.now() - lastCheckAt < FOCUS_MIN_GAP_MS) return;
      inFlight = true;
      lastCheckAt = Date.now();
      try {
        const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json();
        if (!data.authenticated) {
          setIsAuthenticated(false);
          setStudentProfile({ name: '', cohort: '', code: '' });
          if (data.reason === 'KICKED_NEW_DEVICE' || data.reason === 'CODE_SUSPENDED') {
            const kickMsg =
              data.message ||
              'มีการสลับไปใช้งานรหัสนี้บนอุปกรณ์อื่น เครื่องเดิมจึงออกจากระบบอัตโนมัติค่ะ (หากต้องการใช้เครื่องนี้ต่อ กรอกรหัสเข้าใหม่ได้เลยค่ะ)';
            setAuthError(kickMsg);
            addToast('⚠️ ตรวจพบการล็อกอินซ้อนจากเครื่องอื่น ตัดการเชื่อมต่อเครื่องนี้แล้วค่ะ', 'error');
          }
        } else if (data.studentName) {
          setStudentProfile((prev) =>
            prev.name !== data.studentName
              ? {
                  name: data.studentName,
                  cohort: data.cohort || prev.cohort,
                  code: data.code || prev.code
                }
              : prev
          );
        }
      } catch (_) {
      } finally {
        inFlight = false;
      }
    };

    const intervalId = setInterval(() => verifyStillActiveDevice(true), AUTO_CHECK_MS);
    window.addEventListener('focus', verifyStillActiveDevice);
    document.addEventListener('visibilitychange', verifyStillActiveDevice);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', verifyStillActiveDevice);
      document.removeEventListener('visibilitychange', verifyStillActiveDevice);
    };
  }, [isAuthenticated, addToast]);

  // Login + Student Key Verification Handler
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    const pw = loginPassword.trim();
    const keyTrimmed = loginKeyInput.trim();

    if (!isAuthenticated && !pw) {
      setAuthError('กรุณากรอกรหัสเข้าใช้งานส่วนตัว (เช่น KM00001-XXXXX) ที่ได้รับจากครูเมย์ก่อนนะคะ');
      return;
    }

    if (requiresStudentKey && !keyTrimmed) {
      setAuthError('กรุณากดปุ่มสีฟ้าเพื่อรับ Gemini API Key ฟรีของคุณ แล้วนำมาวางในช่องที่ 2 ก่อนนะคะ');
      return;
    }

    setAuthSubmitting(true);
    try {
      if (!isAuthenticated) {
        const resPw = await fetch('/api/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            password: pw,
            deviceId: getOrCreateClientDeviceId()
          })
        });
        const dataPw = await resPw.json().catch(() => ({}));
        if (!resPw.ok || !dataPw.ok) {
          setAuthError(dataPw.error || 'รหัสผ่านเข้าห้องเรียนไม่ถูกต้องค่ะ');
          setAuthSubmitting(false);
          return;
        }
        setIsAuthenticated(true);
        setStudentProfile({
          name: dataPw.studentName || 'นักเรียนครูเมย์',
          cohort: dataPw.cohort || '',
          code: dataPw.code || pw.toUpperCase()
        });
      }

      if (keyTrimmed) {
        const resKey = await fetch('/api/verify-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentApiKey: keyTrimmed })
        });
        const dataKey = await resKey.json().catch(() => ({}));
        if (!resKey.ok || !dataKey.ok) {
          setAuthError(dataKey.error || 'API Key ไม่ถูกต้อง กรุณาคัดลอกจาก Google AI Studio มาวางใหม่นะคะ');
          setAuthSubmitting(false);
          return;
        }
        const finalCleanKey = (dataKey.cleanedKey || keyTrimmed).trim();
        const detectedTier = dataKey.keyTier || 'free';
        try {
          localStorage.setItem(STORAGE_STUDENT_KEY, finalCleanKey);
          localStorage.setItem(STORAGE_STUDENT_KEY_TIER, detectedTier);
        } catch (_) {}
        setStudentApiKey(finalCleanKey);
        setStudentKeyTier(detectedTier);
        setLoginKeyInput(finalCleanKey);
      }

      setLoginPassword('');
      addToast('เข้าสู่สตูดิโอครูเมย์เรียบร้อยแล้วค่ะ!', 'success');
    } catch (_) {
      setAuthError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้งค่ะ');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    setIsAuthenticated(false);
    setStudentProfile({ name: '', cohort: '', code: '' });
    setDrawerOpen(false);
    // ล้างประวัติที่ค้างบนหน้าจอ กันข้อมูลของคนเดิมไปปนกับคนที่ล็อกอินต่อในเครื่องเดียวกัน
    setHistoryList([]);
    setSidebarTab('skills');
    setConfirmDeleteId(null);
    convIdsRef.current = {};
    setConvIds({});
    syncedRef.current = new Set();
    imgStore.clearAll(); // ออกจากระบบ = ลบรูปในเครื่อง (เผื่อใช้เครื่องร่วมกัน)
    historyDisabledRef.current = false;
    setHistoryDisabled(false);
    setChatHistories(() => {
      const fresh = {};
      SKILLS_CONFIG.forEach((skill) => {
        fresh[skill.id] = [
          {
            id: `welcome-${skill.id}-${Date.now()}`,
            role: 'model',
            text: skill.welcomeMessage,
            isWelcome: true,
            timestamp: formatTime()
          }
        ];
      });
      return fresh;
    });
  };

  useEffect(() => {
    if (['km2', 'km3', 'km7', 'km9', 'km10', 'km13', 'km14'].includes(activeSkillId)) {
      setQuickFieldsOpen(true);
    }
  }, [activeSkillId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentHistory.length, isGenerating, activeSkillId]);

  useEffect(() => {
    if (!isGenerating) return;
    const steps = [
      `กำลังอ่านรูปภาพและข้อมูลสินค้าด้วยสูตร ${activeSkill.code}...`,
      'กำลังตรวจเช็กกฎเหล็กและคัดเลือก Hook หยุดนิ้ว...',
      'กำลังเรียบเรียง Image Prompt, Video Prompt และบทพูดพร้อมก๊อป...'
    ];
    let idx = 0;
    setLoadingStepText(steps[0]);
    const timer = setInterval(() => {
      idx = (idx + 1) % steps.length;
      setLoadingStepText(steps[idx]);
    }, 2600);
    return () => clearInterval(timer);
  }, [isGenerating, activeSkill.code]);

  const pendingImagesRef = useRef(pendingImages);
  useEffect(() => {
    pendingImagesRef.current = pendingImages;
  }, [pendingImages]);

  const processIncomingFiles = useCallback(
    async (fileList) => {
      const imageFiles = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      const existingList = pendingImagesRef.current;
      const currentCount = existingList.length;
      const available = Math.max(0, MAX_ATTACHED_IMAGES - currentCount);
      if (available <= 0) {
        addToast(`แนบรูปได้สูงสุดครั้งละ ${MAX_ATTACHED_IMAGES} รูปค่ะ (ลบรูปเดิมออกก่อนได้นะคะ)`, 'warning');
        return;
      }

      const selected = imageFiles.slice(0, available);
      if (imageFiles.length > available) {
        addToast(`แนบให้ ${available} รูปแรกนะคะ (สูงสุดครั้งละ ${MAX_ATTACHED_IMAGES} รูป)`, 'warning');
      }

      const projectedTotal = currentCount + selected.length;
      const compressedBatch = [];
      for (const file of selected) {
        try {
          const item = await compressImageFile(file, projectedTotal);
          compressedBatch.push(item);
        } catch (err) {
          addToast(err.message || 'ประมวลผลรูปภาพไม่สำเร็จ', 'error');
        }
      }

      if (compressedBatch.length > 0) {
        let combined = [...pendingImagesRef.current, ...compressedBatch].slice(0, MAX_ATTACHED_IMAGES);
        // บังคับคุมงบรวมทุกรูปไม่ให้เกิน SAFE_TOTAL_BASE64_BUDGET (~2.2MB) เสมอ แนบครบ 10 รูปพร้อมกันก็ไม่ติดบัค 100%!
        const totalChars = combined.reduce((acc, im) => acc + (im.data ? im.data.length : 0), 0);
        if (totalChars > SAFE_TOTAL_BASE64_BUDGET) {
          const perImgCap = Math.floor(SAFE_TOTAL_BASE64_BUDGET / Math.max(1, combined.length));
          combined = await Promise.all(
            combined.map(async (im) => {
              if (im.previewUrl && im.previewUrl.length > perImgCap) {
                const shrunkUrl = await shrinkDataUrlToCap(im.previewUrl, perImgCap);
                return { ...im, previewUrl: shrunkUrl, data: shrunkUrl.split(',')[1] || im.data };
              }
              return im;
            })
          );
        }
        setPendingImages(combined);
      }
    },
    [addToast]
  );

  useEffect(() => {
    const canEnterStudio = isAuthenticated && (Boolean(studentApiKey) || !requiresStudentKey);
    if (!canEnterStudio) return;

    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        processIncomingFiles(pastedFiles);
        addToast(`วางรูปภาพจากคลิปบอร์ดแล้ว (${pastedFiles.length} รูป)`, 'success');
      }
    };

    const onDragEnter = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        dragCounterRef.current += 1;
        setIsDraggingFile(true);
      }
    };
    const onDragOver = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const onDragLeave = () => {
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) setIsDraggingFile(false);
    };
    const onDrop = (e) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
      if (e.dataTransfer?.files?.length) {
        processIncomingFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [isAuthenticated, studentApiKey, requiresStudentKey, processIncomingFiles, addToast]);

  const swapImage = (idx, dir) => {
    const target = idx + dir;
    setPendingImages((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const removeImage = (idx) => {
    setPendingImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSelectSkill = (skillId) => {
    if (isGenerating) {
      addToast('กรุณารอให้ครู AI สร้างคำตอบรอบนี้เสร็จสักครู่นะคะ', 'warning');
      return;
    }
    setActiveSkillId(skillId);
    setDrawerOpen(false);
  };

  // ============================ ประวัติแชทบน Cloud ============================
  const historyApi = async (payload) => {
    const res = await fetch('/api/history', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) data.unauth = true;
    return data;
  };

  const setConvIdFor = (skillId, id) => {
    convIdsRef.current = { ...convIdsRef.current, [skillId]: id };
    setConvIds(convIdsRef.current);
  };

  const makeWelcomeMsg = (skill) => ({
    id: `welcome-${skill.id}-${Date.now()}`,
    role: 'model',
    text: skill.welcomeMessage,
    isWelcome: true,
    timestamp: formatTime()
  });

  const markHistoryDisabled = () => {
    historyDisabledRef.current = true;
    setHistoryDisabled(true);
  };

  const refreshHistory = async () => {
    if (historyDisabledRef.current) return;
    setHistoryLoading(true);
    try {
      const data = await historyApi({ op: 'list' });
      if (data.disabled) {
        markHistoryDisabled();
        return;
      }
      if (data.ok) {
        setHistoryList(sortHistoryList(data.conversations || []));
        if (data.limits) setHistoryLimits(data.limits);
        setHistoryError('');
      } else if (!data.unauth) {
        setHistoryError(data.error || 'โหลดประวัติไม่สำเร็จ ลองใหม่อีกครั้งนะคะ');
      }
    } catch (_) {
      setHistoryError('โหลดประวัติไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่ค่ะ');
    } finally {
      setHistoryLoading(false);
    }
  };

  // แชทเก่าสุดถูกลบอัตโนมัติ (Rolling Limit) — ถ้าเป็นแชทที่เปิดอยู่ใน Skill ไหน ให้ตัดการผูกกับ Cloud
  const handleEvicted = (ids) => {
    const gone = new Set(ids);
    ids.forEach((cid) => imgStore.deleteConv(cid));
    Object.entries(convIdsRef.current).forEach(([sid, cid]) => {
      if (cid && gone.has(cid)) setConvIdFor(sid, null);
    });
    setHistoryList((prev) => prev.filter((c) => !gone.has(c.id)));
  };

  // บันทึกเฉพาะข้อความ (ไม่ส่งรูป) ขึ้น Cloud หลังได้คำตอบครบแล้ว — ส่งเฉพาะข้อความที่ยังไม่เคยบันทึก
  const persistConversation = async (skill, finalHistory) => {
    if (historyDisabledRef.current) return;
    const eligible = finalHistory.filter(
      (m) => !m.isWelcome && !m.isError && m.text && (m.role === 'user' || m.role === 'model')
    );
    const firstUser = eligible.find((m) => m.role === 'user');
    if (!firstUser) return;

    let convId = convIdsRef.current[skill.id];
    if (!convId) {
      convId = newConvId();
      setConvIdFor(skill.id, convId);
    }
    const pending = eligible
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !syncedRef.current.has(`${convId}:${m.id}`));
    if (pending.length === 0) return;

    // เก็บรูปของข้อความที่ผู้ใช้แนบไว้ "ในเครื่องนี้" (ไม่ส่งขึ้น Cloud)
    pending.forEach(({ m }) => {
      if (m.role === 'user' && Array.isArray(m.images) && m.images.length > 0) {
        imgStore.save(convId, m.id, m.images);
      }
    });

    const title = makeConvTitle(skill, firstUser);
    try {
      for (let i = 0; i < pending.length; i += 10) {
        const chunk = pending.slice(i, i + 10);
        const data = await historyApi({
          op: 'save',
          id: convId,
          skillId: skill.id,
          title,
          messages: chunk.map(({ m, idx }) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            imageCount: (Array.isArray(m.images) ? m.images.length : m.imageCount) || 0,
            seq: idx,
            ts: Date.now()
          }))
        });
        if (data.disabled) {
          markHistoryDisabled();
          return;
        }
        if (!data.ok) {
          if (data.code === 'CONV_FULL') addToast(data.error, 'warning');
          return;
        }
        chunk.forEach(({ m }) => syncedRef.current.add(`${convId}:${m.id}`));
        if (data.evicted && data.evicted.length) handleEvicted(data.evicted);
      }
      refreshHistory();
    } catch (_) {
      // เน็ตสะดุด: ข้อความที่ยังไม่ขึ้น Cloud จะถูกส่งซ้ำอัตโนมัติในรอบถัดไป
    }
  };

  const handleNewChat = () => {
    if (isGenerating) {
      addToast('กรุณารอให้ครู AI สร้างคำตอบรอบนี้เสร็จสักครู่นะคะ', 'warning');
      return;
    }
    setChatHistories((prev) => ({ ...prev, [activeSkill.id]: [makeWelcomeMsg(activeSkill)] }));
    setQuickFieldValues((prev) => ({ ...prev, [activeSkill.id]: {} }));
    setPendingImages([]);
    setConvIdFor(activeSkill.id, null);
    setDrawerOpen(false);
    addToast(`เริ่มแชทใหม่ ${activeSkill.code} แล้วค่ะ (แชทเดิมยังอยู่ในประวัติ)`, 'success');
  };

  const openConversation = async (item) => {
    if (isGenerating) {
      addToast('กรุณารอให้ครู AI สร้างคำตอบรอบนี้เสร็จสักครู่นะคะ', 'warning');
      return;
    }
    const skill = SKILLS_CONFIG.find((s) => s.id === item.skillId);
    if (!skill) {
      addToast('ไม่พบ Skill ของแชทนี้แล้วค่ะ', 'warning');
      return;
    }
    try {
      const data = await historyApi({ op: 'get', id: item.id });
      if (!data.ok) {
        addToast(data.error || 'เปิดแชทนี้ไม่สำเร็จ ลองใหม่อีกครั้งนะคะ', 'warning');
        if (data.code === 'NOT_FOUND') refreshHistory();
        return;
      }
      const loaded = (data.messages || []).map((m) => {
        syncedRef.current.add(`${item.id}:${m.id}`);
        return {
          id: m.id,
          role: m.role,
          text: m.text,
          images: [],
          imageCount: m.imageCount || 0,
          timestamp: formatTime(new Date(m.ts || Date.now()))
        };
      });
      const localImgs = await imgStore.loadConv(item.id);
      loaded.forEach((m) => {
        const urls = localImgs.get(m.id);
        if (m.role === 'user' && urls && urls.length) {
          m.images = urls.map((u) => ({
            id: u.id,
            name: u.name,
            mimeType: (/^data:([^;]+);/.exec(u.previewUrl) || [])[1] || 'image/jpeg',
            data: u.previewUrl.split(',')[1] || '',
            previewUrl: u.previewUrl
          }));
        }
      });
      setChatHistories((prev) => ({ ...prev, [skill.id]: [makeWelcomeMsg(skill), ...loaded] }));
      setConvIdFor(skill.id, item.id);
      setActiveSkillId(skill.id);
      setPendingImages([]);
      setDrawerOpen(false);
    } catch (_) {
      addToast('เปิดแชทนี้ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่ค่ะ', 'warning');
    }
  };

  const handleTogglePin = async (item) => {
    const want = !item.pinned;
    setHistoryList((prev) =>
      sortHistoryList(prev.map((c) => (c.id === item.id ? { ...c, pinned: want } : c)))
    );
    const data = await historyApi({ op: 'pin', id: item.id, pinned: want }).catch(() => ({ ok: false }));
    if (!data.ok) {
      addToast(data.error || 'ปักหมุดไม่สำเร็จ ลองใหม่อีกครั้งนะคะ', 'warning');
      refreshHistory();
    }
  };

  const handleDeleteConv = async (id) => {
    setConfirmDeleteId(null);
    const data = await historyApi({ op: 'delete', id }).catch(() => ({ ok: false }));
    if (!data.ok) {
      addToast(data.error || 'ลบไม่สำเร็จ ลองใหม่อีกครั้งนะคะ', 'warning');
      return;
    }
    setHistoryList((prev) => prev.filter((c) => c.id !== id));
    imgStore.deleteConv(id);
    // ถ้าลบแชทที่เปิดอยู่ ให้ล้างหน้าจอของ Skill นั้นด้วย (เหมือน Gemini)
    Object.entries(convIdsRef.current).forEach(([sid, cid]) => {
      if (cid === id) {
        setConvIdFor(sid, null);
        const sk = SKILLS_CONFIG.find((s) => s.id === sid);
        if (sk) setChatHistories((prev) => ({ ...prev, [sid]: [makeWelcomeMsg(sk)] }));
      }
    });
    addToast('ลบแชทออกจากประวัติแล้วค่ะ', 'success');
  };

  useEffect(() => {
    if (isAuthenticated) refreshHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // กลับมาที่แท็บ/แอปอีกครั้ง → ดึงรายการล่าสุด (ซิงก์ข้ามอุปกรณ์ ไม่ต้องเรียลไทม์ ประหยัดโควตา)
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 15000) {
        last = Date.now();
        refreshHistory();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  const buildApiContents = (historyArray) => {
    const cleanTurns = historyArray.filter((m) => !m.isWelcome && !m.isError).slice(-10);
    const lastTurnIndex = cleanTurns.length - 1;

    // รองรับส่งรูปเข้า API ครบทั้ง 10 รูปของคำสั่งล่าสุด 100% พร้อมคุมงบรวมไม่เกิน ~2.4MB!
    let imgBudget = MAX_ATTACHED_IMAGES;
    let charBudget = 2450000;
    const allowedImageIds = new Set();

    for (let i = lastTurnIndex; i >= 0; i--) {
      const m = cleanTurns[i];
      const isLatestTurn = i === lastTurnIndex;
      if (m.role === 'user' && Array.isArray(m.images) && m.images.length > 0 && imgBudget > 0) {
        for (let j = 0; j < m.images.length; j++) {
          const im = m.images[j];
          const imLen = im?.data ? im.data.length : 0;
          // คำสั่งล่าสุดที่เราเพิ่งกดส่ง ต้องได้สิทธิ์ส่งครบทั้ง 10 รูปเสมอ! ส่วนรูปในข้อความเก่าๆ ส่งเฉพาะเมื่อเหลืองบว่าง
          if (imgBudget > 0 && (isLatestTurn || charBudget - imLen >= 0)) {
            allowedImageIds.add(im.id);
            imgBudget -= 1;
            charBudget -= imLen;
          }
        }
        // หากคำสั่งล่าสุดมีแนบรูปชุดใหม่มาแล้ว ไม่ต้องแบกรูปเก่าจากรอบก่อนซ้ำซ้อน (เก็บเนื้อความแชทไว้ครบ แต่ประหยัดเวลาประมวลผล!)
        if (isLatestTurn && allowedImageIds.size >= 4) {
          break;
        }
      }
    }

    const contents = [];
    for (const msg of cleanTurns) {
      if (msg.role === 'user') {
        const parts = [
          {
            text:
              msg.text ||
              'ช่วยวิเคราะห์รูปภาพและสร้างคำสั่งตามกฎของ Skill นี้อย่างครบถ้วนค่ะ'
          }
        ];
        if (Array.isArray(msg.images) && msg.images.length > 0) {
          msg.images.forEach((im) => {
            if (allowedImageIds.has(im.id)) {
              parts.push({
                inlineData: {
                  mimeType: im.mimeType,
                  data: im.data
                }
              });
            }
          });
        }
        contents.push({ role: 'user', parts });
      } else if (msg.role === 'model') {
        contents.push({
          role: 'model',
          parts: [{ text: msg.text || '' }]
        });
      }
    }
    return contents;
  };

  // Call Secure Backend /api/generate (Prompts stay 100% hidden on Vercel server!)
  const callProtectedBackend = async (skill, contents) => {
    const res = await fetch('/api/generate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skillId: skill.id,
        contents,
        studentApiKey,
        preferredModel,
        keyTier: studentKeyTier || ''
      })
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 401) {
      setIsAuthenticated(false);
      setStudentProfile({ name: '', cohort: '', code: '' });
      const kickErr =
        data.error ||
        'รหัสของคุณมีการล็อกอินซ้อนจากอุปกรณ์อื่น หรือเซสชันหมดอายุ กรุณาล็อกอินใหม่อีกครั้งค่ะ';
      setAuthError(kickErr);
      throw new Error(kickErr);
    }

    if (res.status === 413) {
      throw new Error('ขนาดไฟล์รูปภาพรวมใหญ่เกินไปค่ะ กรุณากดปุ่มล้างแชทหรือลดจำนวนรูปที่แนบแล้วส่งใหม่อีกครั้งนะคะ');
    }

    if (data.code === 'INVALID_STUDENT_KEY' || data.code === 'MISSING_STUDENT_KEY') {
      setModalKeyDraft(studentApiKey);
      setModalKeyError(data.error || 'กรุณาตรวจสอบ Gemini API Key ของคุณค่ะ');
      setApiModalOpen(true);
      throw new Error(data.error);
    }

    if (!res.ok) {
      throw new Error(data.error || `เกิดข้อผิดพลาดในการเชื่อมต่อ (HTTP ${res.status})`);
    }

    return {
      reply: data.reply || '',
      modelUsed: data.modelUsed || '',
      usage: data.usage || null,
      priorityUsed: Boolean(data.priorityUsed),
      autoSwitched: Boolean(data.autoSwitched),
      downgradedFromPaidModel: Boolean(data.downgradedFromPaidModel)
    };
  };

  const handleSendMessage = async (overrideQuickText = null) => {
    if (isGenerating) return;

    if (requiresStudentKey && !studentApiKey) {
      setModalKeyDraft('');
      setModalKeyError('');
      setApiModalOpen(true);
      return;
    }

    const typedText = overrideQuickText !== null ? overrideQuickText : userInput.trim();

    const helperLines = [];
    if (overrideQuickText === null) {
      (activeSkill.quickFields || []).forEach((field) => {
        const val = String(currentQuickValues[field.id] || '').trim();
        if (val) helperLines.push(`- ${field.label}: ${val}`);
      });
    }

    let finalUserText = '';
    let usedAutoText = false;
    if (helperLines.length > 0) {
      finalUserText = `📌 ข้อมูลเพิ่มเติมที่ระบุ:\n${helperLines.join('\n')}`;
      if (typedText) finalUserText += `\n\n${typedText}`;
    } else {
      finalUserText = typedText;
    }

    if (!finalUserText && pendingImages.length === 0) {
      addToast('กรุณาแนบรูปภาพ หรือพิมพ์ข้อความ/เลือกปุ่มลัดก่อนกดส่งนะคะ', 'warning');
      textareaRef.current?.focus();
      return;
    }

    if (!finalUserText && pendingImages.length > 0) {
      usedAutoText = true;
      if (activeSkill.id === 'km16' && pendingImages.length >= 2) {
        finalUserText =
          'ส่งรูปที่ 1 (ภาพตั้งต้นวิดีโอ) และรูปที่ 2+ (ข้อมูลสินค้าจากตะกร้า) เรียบร้อยแล้วค่ะ ช่วยวิเคราะห์และสร้างสคริปต์ตามสูตรเลยค่ะ';
      } else {
        finalUserText =
          'ส่งรูปภาพสินค้าแล้วค่ะ ช่วยวิเคราะห์และสร้างคำสั่งตามสูตรของ Skill นี้ให้ครบถ้วนเลยค่ะ';
      }
    }

    const userMsgObj = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: finalUserText,
      images: [...pendingImages],
      autoText: usedAutoText,
      timestamp: formatTime()
    };

    const updatedSkillHistory = [...(chatHistories[activeSkill.id] || []), userMsgObj];
    const targetSkill = activeSkill;

    setChatHistories((prev) => ({
      ...prev,
      [targetSkill.id]: updatedSkillHistory
    }));

    if (overrideQuickText === null) {
      setUserInput('');
      setQuickFieldValues((prev) => ({ ...prev, [targetSkill.id]: {} }));
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    }
    setPendingImages([]);
    setIsGenerating(true);

    try {
      const apiContents = buildApiContents(updatedSkillHistory);
      const backendResult = await callProtectedBackend(targetSkill, apiContents);

      const modelMsgObj = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: backendResult.reply,
        modelUsed: backendResult.modelUsed,
        usage: backendResult.usage,
        priorityUsed: backendResult.priorityUsed,
        autoSwitched: backendResult.autoSwitched,
        downgradedFromPaidModel: backendResult.downgradedFromPaidModel,
        timestamp: formatTime()
      };
      setChatHistories((prev) => ({
        ...prev,
        [targetSkill.id]: [...(prev[targetSkill.id] || []), modelMsgObj]
      }));
      persistConversation(targetSkill, [...updatedSkillHistory, modelMsgObj]);
    } catch (err) {
      setChatHistories((prev) => ({
        ...prev,
        [targetSkill.id]: [
          ...(prev[targetSkill.id] || []),
          {
            id: `err-${Date.now()}`,
            role: 'model',
            isError: true,
            text: `⚠️ **แจ้งเตือนจากระบบ**\n\n${err.message || 'เกิดข้อผิดพลาดชั่วคราว กรุณาลองกดส่งใหม่อีกครั้งนะคะ'}`,
            timestamp: formatTime()
          }
        ]
      }));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRetryLastMessage = async () => {
    if (isGenerating) return;
    const targetSkill = activeSkill;
    const historyWithoutTrailingErrors = [...(chatHistories[targetSkill.id] || [])];
    while (
      historyWithoutTrailingErrors.length > 0 &&
      historyWithoutTrailingErrors[historyWithoutTrailingErrors.length - 1].isError
    ) {
      historyWithoutTrailingErrors.pop();
    }

    const hasUserTurn = historyWithoutTrailingErrors.some((m) => m.role === 'user');
    if (!hasUserTurn) return;

    setChatHistories((prev) => ({
      ...prev,
      [targetSkill.id]: historyWithoutTrailingErrors
    }));
    setIsGenerating(true);

    try {
      const apiContents = buildApiContents(historyWithoutTrailingErrors);
      const backendResult = await callProtectedBackend(targetSkill, apiContents);

      const modelMsgObj = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: backendResult.reply,
        modelUsed: backendResult.modelUsed,
        usage: backendResult.usage,
        priorityUsed: backendResult.priorityUsed,
        autoSwitched: backendResult.autoSwitched,
        downgradedFromPaidModel: backendResult.downgradedFromPaidModel,
        timestamp: formatTime()
      };
      setChatHistories((prev) => ({
        ...prev,
        [targetSkill.id]: [...(prev[targetSkill.id] || []), modelMsgObj]
      }));
      persistConversation(targetSkill, [...historyWithoutTrailingErrors, modelMsgObj]);
    } catch (err) {
      setChatHistories((prev) => ({
        ...prev,
        [targetSkill.id]: [
          ...(prev[targetSkill.id] || []),
          {
            id: `err-${Date.now()}`,
            role: 'model',
            isError: true,
            text: `⚠️ **แจ้งเตือนจากระบบ**\n\n${err.message || 'เกิดข้อผิดพลาดชั่วคราว กรุณาลองกดส่งใหม่อีกครั้งนะคะ'}`,
            timestamp: formatTime()
          }
        ]
      }));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleQuickChipClick = (chipText) => {
    if (isGenerating) return;
    const hasConversationStarted = currentHistory.some((m) => m.role === 'user');
    const canSendDirectly =
      hasConversationStarted ||
      pendingImages.length > 0 ||
      ['km2', 'km3', 'km4', 'km17'].includes(activeSkill.id);

    if (canSendDirectly) {
      handleSendMessage(chipText);
    } else {
      setUserInput((prev) => (prev.trim() ? `${prev.trim()} | ${chipText}` : chipText));
      textareaRef.current?.focus();
      addToast('เติมคำสั่งลัดแล้ว แนบรูปสินค้าเพิ่มเติมหรือกด "ส่งคำสั่ง" ได้เลยค่ะ!', 'info');
    }
  };

  const confirmResetCurrentSkill = () => {
    // "ล้างแชทนี้" = ลบรูปที่เก็บไว้ในเครื่องของแชทนี้ด้วย (ข้อความในประวัติบน Cloud ยังอยู่)
    imgStore.deleteConv(convIdsRef.current[activeSkill.id]);
    setChatHistories((prev) => ({
      ...prev,
      [activeSkill.id]: [
        {
          id: `welcome-${activeSkill.id}-${Date.now()}`,
          role: 'model',
          text: activeSkill.welcomeMessage,
          isWelcome: true,
          timestamp: formatTime()
        }
      ]
    }));
    setQuickFieldValues((prev) => ({ ...prev, [activeSkill.id]: {} }));
    setPendingImages([]);
    setConvIdFor(activeSkill.id, null);
    setResetModalOpen(false);
    addToast(`ล้างแชทเริ่มสินค้าใหม่สำหรับ ${activeSkill.code} เรียบร้อยแล้วค่ะ`, 'success');
  };

  const handleSaveModalKey = async () => {
    const draft = modalKeyDraft.trim();
    setModalKeyError('');
    if (!draft) {
      setModalKeyError('กรุณาวาง API Key (ขึ้นต้นด้วย AIza... หรือ AQ...) ก่อนกดบันทึกนะคะ');
      return;
    }

    setModalVerifying(true);
    try {
      const res = await fetch('/api/verify-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentApiKey: draft })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalKeyError(data.error || 'คีย์ไม่ถูกต้อง กรุณาคัดลอกจาก Google AI Studio ใหม่อีกครั้งค่ะ');
        return;
      }
      const finalCleanKey = (data.cleanedKey || draft).trim();
      const detectedTier = data.keyTier || 'free';
      try {
        localStorage.setItem(STORAGE_STUDENT_KEY, finalCleanKey);
        localStorage.setItem(STORAGE_STUDENT_KEY_TIER, detectedTier);
      } catch (_) {}
      setStudentApiKey(finalCleanKey);
      setStudentKeyTier(detectedTier);
      setLoginKeyInput(finalCleanKey);
      setApiModalOpen(false);
      addToast(
        detectedTier === 'paid'
          ? 'บันทึกคีย์เรียบร้อย! สถานะ: 👑 Paid (ผูกบัตร VIP) ค่ะ'
          : 'บันทึกคีย์เรียบร้อย! สถานะ: 🟢 Free (ฟรี 0 บาท) ค่ะ',
        'success'
      );
    } catch (_) {
      setModalKeyError('ไม่สามารถตรวจสอบคีย์ได้ กรุณาลองใหม่อีกครั้งค่ะ');
    } finally {
      setModalVerifying(false);
    }
  };

  const filteredSkills = SKILLS_CONFIG.filter((skill) => {
    const matchCategory = selectedCategory === 'all' || skill.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      skill.code.toLowerCase().includes(q) ||
      skill.title.toLowerCase().includes(q) ||
      skill.shortDesc.toLowerCase().includes(q) ||
      skill.targetPlatform.toLowerCase().includes(q);
    return matchCategory && matchQuery;
  });

  // ==========================================================================
  // RENDER 1: LOADING SESSION CHECK
  // ==========================================================================
  if (authChecking) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-gradient-to-br from-rose-50 via-white to-violet-50 p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-600 to-violet-600 text-white flex items-center justify-center shadow-lg">
            <Sparkles className="w-7 h-7 animate-spin" />
          </div>
          <p className="text-sm font-semibold text-slate-600">กำลังเตรียมห้องสตูดิโอครูเมย์...</p>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // RENDER 2: LOGIN GATE + STUDENT GEMINI KEY ONBOARDING SCREEN
  // ==========================================================================
  const canEnterStudio = isAuthenticated && (Boolean(studentApiKey) || !requiresStudentKey);

  if (!canEnterStudio) {
    return (
      <div className="min-h-[100dvh] w-full overflow-y-auto bg-gradient-to-br from-rose-100/80 via-pink-50/60 to-violet-100/80 flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white/95 backdrop-blur rounded-3xl shadow-2xl border border-rose-100 p-6 sm:p-8 my-auto">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-rose-600 via-pink-500 to-violet-600 text-white flex items-center justify-center mx-auto mb-3 shadow-lg shadow-rose-500/25">
              <Sparkles className="w-8 h-8" />
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Official Studio • ครบชุด KM1 – KM19 by ครูเมย์</span>
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-2">
              KruMay AI Skill Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
              สตูดิโอสร้างสคริปต์และ Prompt ปักตะกร้า TikTok Shop สำหรับนักเรียนในคอร์ส
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            {/* Step 1: Classroom Password */}
            {isAuthenticated ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-800 truncate">
                    ✅ ยืนยันรหัสแล้ว: {studentProfile.name || 'นักเรียนครูเมย์'}{' '}
                    {shownCode ? `(${shownCode})` : ''}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    เหลือแค่เชื่อม Gemini API Key ด้านล่างก็เข้าใช้งานได้ทันทีค่ะ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 text-[11px] font-semibold cursor-pointer"
                >
                  สลับรหัสอื่น
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-rose-100 bg-rose-50/40 p-4">
                <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-rose-600" />
                  <span>1. รหัสเข้าใช้งานส่วนตัว (Access Code รับจากครูเมย์)</span>
                </label>
                <div className="relative">
                  <input
                    type={showLoginPw ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value.toUpperCase())}
                    placeholder="เช่น KM00001-XXXXX"
                    className="w-full px-3.5 py-2.5 pr-11 rounded-xl border border-slate-200 bg-white text-sm font-mono font-bold tracking-wider uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-2 text-[11px] font-medium text-rose-700 leading-relaxed">
                  🔄 <strong>สลับอุปกรณ์เรียนได้อิสระ (มือถือ / แท็บเล็ต / คอม)</strong> แต่ห้ามเปิดใช้งานพร้อมกัน 2 เครื่อง (เมื่อล็อกอินเครื่องใหม่ ระบบจะออกจากระบบในเครื่องเก่าให้อัตโนมัติค่ะ)
                </p>
              </div>
            )}

            {/* Step 2: Student's Own Free Gemini API Key */}
            <div className="rounded-2xl border border-violet-100 bg-violet-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Key className="w-4 h-4 text-violet-600" />
                  <span>2. เชื่อมคีย์ Gemini ของตัวเอง (ฟรี! ทำแค่ครั้งแรก)</span>
                </label>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
                >
                  <span>กดรับ API Key ฟรี</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="relative">
                <input
                  type={showKeyText ? 'text' : 'password'}
                  value={loginKeyInput}
                  onChange={(e) => setLoginKeyInput(e.target.value)}
                  placeholder="วางคีย์ที่ขึ้นต้นด้วย AIza... หรือ AQ... ตรงนี้ค่ะ"
                  className="w-full px-3.5 py-2.5 pr-11 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyText((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Step-by-step Accordion for Beginners */}
              <div className="rounded-xl bg-white border border-violet-100 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowGuideStepsOnLogin((v) => !v)}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-violet-700 flex items-center justify-between hover:bg-violet-50/50 cursor-pointer"
                >
                  <span>💡 มือใหม่กดดูวิธีรับคีย์ฟรีจากบัญชี Gmail ตัวเองใน 3 คลิก</span>
                  {showGuideStepsOnLogin ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {showGuideStepsOnLogin && (
                  <ol className="px-4 pb-3 pt-1 text-xs text-slate-600 list-decimal pl-7 space-y-1.5 leading-relaxed border-t border-violet-50">
                    <li>
                      กดปุ่มสีฟ้า <strong>"กดรับ API Key ฟรี"</strong> ด้านบน แล้วล็อกอินด้วยบัญชี{' '}
                      <strong>Gmail ของตัวเอง</strong>
                    </li>
                    <li>
                      กดปุ่มสีฟ้า <strong>"Create API key"</strong> (หากมีหน้าต่างเด้งถามให้ติ๊กถูกแล้วกด Create API key in new project)
                    </li>
                    <li>
                      กดคัดลอก (Copy) รหัสยาวๆ ที่ขึ้นต้นด้วย <code>AIza...</code> หรือ <code>AQ...</code> แล้วนำมาวางในช่องด้านบน ระบบจะจำไว้ในเครื่องให้อัตโนมัติ ไม่ต้องกรอกซ้ำค่ะ!
                    </li>
                  </ol>
                )}
              </div>
            </div>

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-rose-600 via-pink-500 to-violet-600 hover:from-rose-700 hover:to-violet-700 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-rose-500/25 transition active:scale-[0.99] cursor-pointer"
            >
              {authSubmitting ? 'กำลังตรวจสอบข้อมูล...' : 'เข้าใช้งานสตูดิโอครูเมย์ ✨'}
            </button>
          </form>

          <p className="text-[11px] text-slate-400 text-center mt-5">
            🔒 คีย์ของคุณบันทึกไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น • รองรับมือถือ แท็บเล็ต และคอมพิวเตอร์
          </p>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // RENDER 3: MAIN KRUMAY AI SKILL STUDIO (EXACT ATTACHED REACT DESIGN)
  // ==========================================================================
  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-rose-50/30 text-slate-800 select-text">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-medium transition-all ${
              t.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : t.type === 'error'
                ? 'bg-rose-600 text-white border-rose-500'
                : t.type === 'warning'
                ? 'bg-amber-500 text-white border-amber-400'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {t.type === 'error' || t.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" />
            )}
            <span className="leading-snug">{t.message}</span>
          </div>
        ))}
      </div>

      {/* Drag & Drop Global Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-[90] bg-indigo-600/20 backdrop-blur-sm border-4 border-dashed border-rose-500 m-3 rounded-3xl flex items-center justify-center pointer-events-none">
          <div className="bg-white px-8 py-6 rounded-3xl shadow-2xl text-center border border-rose-100">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <ImagePlus className="w-8 h-8" />
            </div>
            <p className="font-bold text-lg text-slate-900">
              ปล่อยรูปภาพเพื่อแนบเข้า {activeSkill.code}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              รองรับสูงสุด 10 รูปพร้อมกัน (เรียงลำดับรูปที่ 1–10 อัตโนมัติ)
            </p>
          </div>
        </div>
      )}

      {/* Mobile & Tablet Top Bar */}
      <header className="lg:hidden shrink-0 bg-white/95 backdrop-blur border-b border-rose-100 px-2.5 py-1.5 flex items-center justify-between gap-1.5 z-30">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex items-center gap-2 bg-gradient-to-r from-rose-50 to-violet-50 border border-rose-200 hover:border-rose-400 rounded-xl px-2 py-1 text-left min-w-0 flex-1 transition active:scale-[0.99]"
        >
          <span className="px-2 py-1 rounded-lg bg-gradient-to-br from-rose-500 to-violet-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0 shadow-sm">
            {activeSkill.code}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[10px] leading-tight font-semibold text-rose-600">
              <Menu className="w-3 h-3 shrink-0" />
              <span className="truncate">เลือก Skill<span className="hidden sm:inline"> (ครบชุด KM1 – KM19)</span></span>
            </div>
            <p className="font-bold text-[11px] leading-tight sm:text-sm text-slate-900 truncate">
              {activeSkill.title}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setModalKeyDraft(studentApiKey);
              setModalKeyError('');
              setApiModalOpen(true);
            }}
            className={`px-2 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
              studentKeyTier === 'paid'
                ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-300'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200'
            }`}
            title="ตั้งค่าคีย์ Gemini ของฉัน (คลิกดูสถานะ Free / Paid)"
          >
            <Key className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[10px] leading-none">
              {studentKeyTier === 'paid' ? '👑 Paid' : '🟢 Free'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setGuideModalOpen(true)}
            className="p-2 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-200 text-xs font-semibold flex items-center gap-1"
            title="ดูคู่มือวิธีใช้งาน"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">วิธีใช้</span>
          </button>
          <button
            type="button"
            onClick={() => !isGenerating && setResetModalOpen(true)}
            className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-600 border border-slate-200 text-xs"
            title="ล้างแชทนี้"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Studio Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden"
          />
        )}

        {/* Left Smart Skill Selector Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 z-50 w-[88vw] max-w-[375px] lg:w-[355px] xl:w-[380px] bg-white border-r border-rose-100 flex flex-col transform transition-transform duration-300 ease-out shadow-2xl lg:shadow-none ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="p-4 border-b border-rose-100/80 bg-gradient-to-br from-rose-50/90 via-white to-violet-50/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-rose-600 via-pink-500 to-violet-600 text-white flex items-center justify-center shadow-md shadow-rose-500/20 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="inline-block px-2.5 py-0.5 text-[10px] font-bold tracking-wide rounded-full bg-gradient-to-r from-rose-600 to-violet-600 text-white">
                    ครบชุด KM1 – KM19 • by ครูเมย์
                  </span>
                  <h1 className="font-bold text-base text-slate-900 leading-tight mt-1 truncate">
                    KruMay AI Skill Studio
                  </h1>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="lg:hidden w-9 h-9 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* แท็บ: สกิล | ประวัติ */}
            <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setSidebarTab('skills')}
                className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  sidebarTab === 'skills' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>สกิล</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('history');
                  refreshHistory();
                }}
                className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  sidebarTab === 'history' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <HistoryIcon className="w-3.5 h-3.5" />
                <span>ประวัติ</span>
                {historyList.length > 0 && (
                  <span className="px-1.5 rounded-full bg-rose-100 text-rose-700 text-[10px]">
                    {historyList.length}
                  </span>
                )}
              </button>
            </div>

            {sidebarTab === 'skills' && (
              <>
            {/* Search Box */}
            <div className="relative mt-3.5">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหา KM1 – KM19, อวัยวะปากแซ่บ, โกดัง, 3D..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl border border-rose-200/80 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Filter Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 mt-3" style={{ scrollbarWidth: 'none' }}>
              {CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                      isSelected
                        ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
              </>
            )}
          </div>

          {/* แท็บประวัติแชท */}
          {sidebarTab === 'history' && (
            <div className="flex-1 overflow-y-auto bg-slate-50/70 flex flex-col">
              <div className="p-3 pb-1">
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 text-white font-bold text-sm shadow-md shadow-rose-500/20 cursor-pointer active:scale-[0.99] transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>แชทใหม่ ({activeSkill.code})</span>
                </button>
              </div>

              <div className="flex-1 px-3 pb-3 pt-1 space-y-1.5">
                {historyDisabled ? (
                  <div className="text-center py-10 px-4 text-slate-400">
                    <HistoryIcon className="w-7 h-7 mx-auto mb-2 opacity-60" />
                    <p className="text-sm font-medium">ระบบประวัติแชทยังไม่เปิดใช้งาน</p>
                    <p className="text-xs mt-1">ครูเมย์ยังไม่ได้ตั้งค่าฐานข้อมูล แชทยังใช้งานได้ปกติค่ะ</p>
                  </div>
                ) : historyError && historyList.length === 0 ? (
                  <div className="text-center py-10 px-4 text-slate-500">
                    <p className="text-sm font-medium">{historyError}</p>
                    <button
                      type="button"
                      onClick={refreshHistory}
                      className="mt-3 px-4 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      ลองใหม่
                    </button>
                  </div>
                ) : historyLoading && historyList.length === 0 ? (
                  <div className="text-center py-10 text-slate-400 text-sm">กำลังโหลดประวัติ...</div>
                ) : historyList.length === 0 ? (
                  <div className="text-center py-10 px-4 text-slate-400">
                    <HistoryIcon className="w-7 h-7 mx-auto mb-2 opacity-60" />
                    <p className="text-sm font-medium">ยังไม่มีประวัติแชท</p>
                    <p className="text-xs mt-1">เริ่มคุยกับครู AI แล้วแชทจะมาโผล่ที่นี่ เปิดต่อได้ทุกเครื่องค่ะ</p>
                  </div>
                ) : (
                  historyList.map((item) => {
                    const isOpen = convIds[activeSkill.id] === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border transition ${
                          isOpen
                            ? 'bg-gradient-to-r from-rose-50 to-violet-50 border-rose-300'
                            : 'bg-white border-slate-200 hover:border-rose-200'
                        }`}
                      >
                        {confirmDeleteId === item.id ? (
                          <div className="p-2.5 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-rose-700">ลบแชทนี้ถาวร?</span>
                            <div className="flex gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteConv(item.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                ลบ
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-stretch">
                            <button
                              type="button"
                              onClick={() => openConversation(item)}
                              className="flex-1 min-w-0 text-left px-3 py-2.5 cursor-pointer"
                            >
                              <p className="text-xs sm:text-[13px] font-semibold text-slate-800 truncate">
                                {item.title}
                              </p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                {fmtAgo(item.updatedAt)} • {item.msgCount} ข้อความ
                              </p>
                            </button>
                            <div className="flex items-center pr-1">
                              <button
                                type="button"
                                onClick={() => handleTogglePin(item)}
                                title={item.pinned ? 'เลิกปักหมุด' : 'ปักหมุด (ไม่ถูกลบอัตโนมัติ)'}
                                aria-label={item.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}
                                className={`p-2 rounded-lg transition cursor-pointer ${
                                  item.pinned
                                    ? 'text-amber-500 hover:bg-amber-50'
                                    : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50'
                                }`}
                              >
                                {item.pinned ? (
                                  <Pin className="w-4 h-4" fill="currentColor" />
                                ) : (
                                  <PinOff className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="ลบแชทนี้"
                                aria-label="ลบแชทนี้"
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-3 py-2 border-t border-slate-200 bg-white text-[10px] text-slate-500 leading-relaxed">
                เก็บเฉพาะข้อความ ไม่เก็บรูป • เก็บล่าสุด {historyLimits.keep} แชท (ปักหมุดได้ {historyLimits.maxPinned} แชท
                ไม่ถูกลบอัตโนมัติ)
              </div>
            </div>
          )}

          {/* 19 Sequential Skills List */}
          {sidebarTab === 'skills' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50/70">
            {filteredSkills.length === 0 ? (
              <div className="text-center py-12 px-4 text-slate-400">
                <Search className="w-7 h-7 mx-auto mb-2 opacity-60" />
                <p className="text-sm font-medium">ไม่พบ Skill ที่ตรงกับคำค้นหาค่ะ</p>
              </div>
            ) : (
              filteredSkills.map((skill) => {
                const isActive = skill.id === activeSkill.id;
                const activeTurns = (chatHistories[skill.id] || []).filter((m) => !m.isWelcome).length;

                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => handleSelectSkill(skill.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all flex items-start gap-3 group cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-rose-50/95 to-violet-50/85 border-rose-400 shadow-sm ring-1 ring-rose-400/30'
                        : 'bg-white border-slate-200/80 hover:border-rose-200 hover:bg-white'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 font-bold transition ${
                        isActive
                          ? 'bg-gradient-to-br from-rose-500 to-violet-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 group-hover:bg-rose-50 group-hover:text-rose-600'
                      }`}
                    >
                      <SkillIcon name={skill.iconName} className="w-3.5 h-3.5 mb-0.5" />
                      <span className="text-[10px] leading-none">{skill.code}</span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`font-bold text-xs sm:text-sm truncate ${
                            isActive ? 'text-rose-700' : 'text-slate-800'
                          }`}
                        >
                          {skill.title}
                        </span>
                        {activeTurns > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 shrink-0">
                            คุยค้างไว้
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5 leading-relaxed">
                        {skill.uploadHint}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[10px] font-medium">
                          {skill.targetPlatform}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          )}

          {/* Sidebar Footer: Student Identity + Key Status + Logout */}
          <div className="p-3 border-t border-slate-200 bg-white space-y-2 text-xs">
            {studentProfile.name && (
              <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
                <span className="font-bold text-slate-800 truncate">
                  👩‍🎓 {studentProfile.name}
                </span>
                {shownCode && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-100 font-mono font-semibold shrink-0">
                    {shownCode}
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalKeyDraft(studentApiKey);
                  setModalKeyError('');
                  setApiModalOpen(true);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-semibold truncate transition cursor-pointer ${
                  studentKeyTier === 'paid'
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                }`}
                title="คลิกเพื่อดูสถานะคีย์ (Free / Paid) หรือเปลี่ยนคีย์ใหม่"
              >
                <Key className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{maskApiKey(studentApiKey)}</span>
                {studentApiKey && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      studentKeyTier === 'paid'
                        ? 'bg-amber-500 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {studentKeyTier === 'paid' ? 'PAID' : 'FREE'}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-semibold shrink-0 flex items-center gap-1 transition cursor-pointer"
                title="ออกจากระบบห้องเรียน"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออก</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Right Studio Main Column */}
        <main className="flex-1 flex flex-col min-w-0 bg-rose-50/20 overflow-hidden">
          {/* Skill Info Banner */}
          <section className="shrink-0 bg-white border-b border-rose-100 px-4 sm:px-6 py-1.5 lg:py-3 shadow-sm z-20 max-h-[45dvh] overflow-y-auto lg:max-h-none lg:overflow-visible">
            {/* ปุ่มซ่อน/แสดงแบนเนอร์ (ใช้ได้ทุกขนาดหน้าจอ) */}
            <button
              type="button"
              onClick={() => setBannerOpen((v) => !v)}
              aria-expanded={bannerOpen}
              className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer hover:bg-rose-50/60 rounded-lg px-1 transition"
            >
              <span className="flex items-center gap-2 min-w-0 text-xs font-semibold text-slate-700">
                <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white font-bold text-[10px] shrink-0">
                  {activeSkill.code}
                </span>
                <span className="truncate">
                  {bannerOpen ? 'ซ่อนรายละเอียด Skill / โมเดล' : 'แสดงรายละเอียด Skill / โมเดล'}
                </span>
              </span>
              {bannerOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            <div className={`max-w-5xl mx-auto pt-2 lg:pt-0 ${bannerOpen ? 'block' : 'hidden'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3 lg:flex-col-reverse lg:items-stretch lg:gap-2">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-violet-600 text-white font-bold text-xs flex-col items-center justify-center shrink-0 shadow-sm">
                    <SkillIcon name={activeSkill.iconName} className="w-4 h-4 mb-0.5" />
                    <span>{activeSkill.code}</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="sm:hidden px-2 py-0.5 rounded-md bg-rose-600 text-white font-bold text-xs">
                        {activeSkill.code}
                      </span>
                      <h2 className="font-bold text-base sm:text-lg text-slate-900 leading-snug">
                        {activeSkill.code}: {activeSkill.title}
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                        <Video className="w-3 h-3" />
                        <span>{activeSkill.targetPlatform}</span>
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2.5 py-1 leading-relaxed">
                        💡 {activeSkill.uploadHint}
                      </span>
                    </div>

                    {/* Active Model Live Price-Per-Click & Smoothness Strip */}
                    {(() => {
                      const menuModels = getMenuModels(studentKeyTier);
                      const activeM =
                        menuModels.find((m) => m.id === preferredModel) || menuModels[0];
                      const standardModels = menuModels;
                      const vipPaidModels = [];
                      const isVipSelectedWithFreeKey =
                        activeM.zone === 'vip_paid' && studentKeyTier !== 'paid';

                      const livePriceBadge =
                        studentKeyTier === 'paid'
                          ? `💳 คีย์ Paid ของคุณ: ${getPaidPriceText(activeM)}`
                          : activeM.zone === 'vip_paid'
                          ? `👑 โมเดลเฉพาะคีย์ Paid (${activeM.paidPriceLabel.replace('คีย์ Paid: ', '')})`
                          : `🟢 คีย์ฟรีของคุณ: 0 บาท/คลิก${activeM.freeNote ? ` • ${activeM.freeNote}` : ''}`;

                      return (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <div className="lg:hidden flex items-center gap-1.5 w-full sm:w-auto mb-0.5 sm:mb-0">
                              <select
                                value={preferredModel}
                                onChange={(e) => setPreferredModel(e.target.value)}
                                className="flex-1 sm:flex-initial px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-rose-400 min-w-0"
                              >
                                <optgroup label={studentKeyTier === 'paid' ? '💳 เมนูคีย์ Paid (ราคาต่อคลิก)' : '🟢 เมนูคีย์ฟรี (ทุกรุ่น 0฿)'}>
                                  {standardModels.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {getMenuOptionLabel(m, studentKeyTier)}
                                    </option>
                                  ))}
                                </optgroup>
                                {vipPaidModels.length > 0 && (
                                  <optgroup label="👑 ท่อ VIP ไร้คนแย่งคิว (เฉพาะคีย์ผูกบัตร Paid)">
                                    {vipPaidModels.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.shortLabel}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </select>
                              <button
                                type="button"
                                onClick={() => setModelGuideModalOpen(true)}
                                className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs shrink-0 cursor-pointer"
                              >
                                💰 เรตราคา/คลิก
                              </button>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border font-bold ${activeM.colorClass}`}
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>{livePriceBadge}</span>
                            </span>
                            <span className="text-slate-600 font-medium hidden sm:inline">
                              • {activeM.speedTag}
                            </span>
                            <button
                              type="button"
                              onClick={() => setModelGuideModalOpen(true)}
                              className="hidden lg:inline-flex items-center gap-1 text-violet-700 hover:text-rose-600 font-bold underline underline-offset-2 ml-1 cursor-pointer"
                            >
                              <span>💰 ดูตารางคลิกละกี่บาท & ท่อลื่นไร้คิว</span>
                            </button>
                          </div>

                          {isVipSelectedWithFreeKey && (
                            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                              <span>
                                💡 คีย์ปัจจุบันเป็น <strong>🟢 Free (0฿)</strong> — หากกดส่งในโหมด VIP นี้ ระบบจะสลับลงท่อไว <strong>3.5 Flash-Lite (ฟรี 0฿)</strong> ให้อัตโนมัติ (หรือผูกบัตรใน AI Studio เพื่อปลดล็อกท่อ VIP ได้เลยค่ะ)
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreferredModel('auto-free-hunt')}
                                className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
                              >
                                สลับไปท่อไว 0฿
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Desktop Action Buttons */}
                <div className="hidden lg:flex flex-wrap items-center justify-end gap-2 shrink-0">
                  <select
                    value={preferredModel}
                    onChange={(e) => setPreferredModel(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-rose-400 max-w-[290px]"
                    title="เลือกโมเดล (แสดงราคาต่อคลิกชัดเจน ทั้งโหมดฟรี 0฿ และท่อ VIP ไร้คนแย่งคิว)"
                  >
                    <optgroup label={studentKeyTier === 'paid' ? '💳 เมนูคีย์ Paid (ราคาต่อคลิก)' : '🟢 เมนูคีย์ฟรี (ทุกรุ่น 0฿)'}>
                      {getMenuModels(studentKeyTier).map((m) => (
                        <option key={m.id} value={m.id}>
                          {getMenuOptionLabel(m, studentKeyTier)}
                        </option>
                      ))}
                    </optgroup>
                    {MODEL_CATALOG_GUIDE.some((m) => m.zone === 'vip_paid') && (
                      <optgroup label="👑 ท่อ VIP ไร้คนแย่งคิว (เฉพาะคีย์ผูกบัตร Paid)">
                        {MODEL_CATALOG_GUIDE.filter((m) => m.zone === 'vip_paid').map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setModalKeyDraft(studentApiKey);
                      setModalKeyError('');
                      setApiModalOpen(true);
                    }}
                    className={`px-3 py-2 rounded-xl border font-semibold text-xs flex items-center gap-1.5 transition active:scale-95 cursor-pointer ${
                      studentKeyTier === 'paid'
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                    title="คลิกดูรายละเอียดสถานะคีย์ (Free 0 บาท / Paid คิดตามจริง)"
                  >
                    <Key className="w-4 h-4 shrink-0" />
                    <span>คีย์ของฉัน</span>
                    {studentApiKey && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          studentKeyTier === 'paid'
                            ? 'bg-amber-500 text-white'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {studentKeyTier === 'paid' ? '👑 Paid' : '🟢 Free 0฿'}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuideModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 font-semibold text-xs flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>วิธีใช้งาน Skill</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => !isGenerating && setResetModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 hover:border-rose-200 font-semibold text-xs flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>ล้างแชทนี้</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Chat Conversation Stream */}
          <section className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
            <div className="max-w-4xl mx-auto space-y-5 pb-4">
              {currentHistory.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[90%] sm:max-w-[80%] bg-gradient-to-br from-rose-600 to-indigo-600 text-white rounded-3xl rounded-tr-md px-4 sm:px-5 py-3.5 shadow-md">
                        {(!msg.images || msg.images.length === 0) && msg.imageCount > 0 && (
                          <div className="mb-2 text-[11px] text-white/85 bg-white/15 rounded-lg px-2.5 py-1.5">
                            🖼️ แนบรูป {msg.imageCount} รูปในรอบนั้น (รูปไม่ได้อยู่ในเครื่องนี้ ถ้าจะใช้อีกให้แนบใหม่)
                          </div>
                        )}
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-2.5">
                            {msg.images.map((im, idx) => (
                              <div
                                key={im.id || idx}
                                onClick={() => setLightboxUrl(im.previewUrl)}
                                className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-white/30 bg-black/20 cursor-zoom-in"
                              >
                                <img
                                  src={im.previewUrl}
                                  alt={`รูปที่ ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-white">
                                  รูปที่ {idx + 1}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {msg.text && (
                          <div className="text-sm sm:text-base whitespace-pre-wrap leading-relaxed">
                            {msg.text}
                          </div>
                        )}
                        <div className="text-[10px] text-white/75 text-right mt-1.5">
                          {msg.timestamp}
                        </div>
                      </div>
                    </div>
                  );
                }

                const isMsgCopied = copiedMsgId === msg.id;
                return (
                  <div key={msg.id} className="flex items-start gap-2.5 sm:gap-3.5">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-rose-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm font-bold text-[11px] mt-0.5">
                      {activeSkill.code}
                    </div>
                    <div className="min-w-0 flex-1 bg-white border border-slate-200/90 rounded-3xl rounded-tl-md px-4 sm:px-6 py-4 shadow-sm">
                      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-bold text-xs sm:text-sm text-slate-800 truncate">
                            ครูเมย์ AI ({activeSkill.code})
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 text-[10px] font-semibold shrink-0">
                            {activeSkill.targetPlatform}
                          </span>
                          {msg.modelUsed && (
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold shrink-0 ${
                                msg.priorityUsed || String(msg.modelUsed).includes('pro') || String(msg.modelUsed).includes('4-neon') || String(msg.modelUsed).includes('4-carbon') || String(msg.modelUsed).includes('4-hydrogen')
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                              title={
                                msg.downgradedFromPaidModel
                                  ? 'คีย์ของคุณเป็นแบบฟรี ระบบจึงสลับลงท่อไวฟรี 0฿ ให้อัตโนมัติค่ะ'
                                  : msg.autoSwitched
                                  ? 'ระบบสลับใช้โมเดลท่อว่างให้อัตโนมัติเพื่อให้ทำงานต่อเนื่องไม่สะดุดค่ะ'
                                  : 'โมเดลและเรตค่าไฟโดยประมาณที่ใช้ประมวลผลคำตอบนี้'
                              }
                            >
                              🤖 {getModelDisplayLabel(msg.modelUsed)} •{' '}
                              {getEstimatedClickCostBadge(
                                msg.modelUsed,
                                studentKeyTier,
                                msg.priorityUsed,
                                msg.usage
                              )}
                              {msg.downgradedFromPaidModel
                                ? ' (สลับโหมดฟรีออโต้)'
                                : msg.autoSwitched
                                ? ' (สลับท่อว่างออโต้)'
                                : ''}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">{msg.timestamp}</span>
                      </div>

                      <RichMessageRenderer markdown={msg.text} onToast={addToast} />

                      {!msg.isWelcome && (
                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                          {msg.isError ? (
                            <>
                              <span className="text-[11px] text-rose-600 font-medium">
                                💡 รูปและข้อความเดิมยังอยู่ครบ กดปุ่มขวาเพื่อส่งซ้ำได้เลยค่ะ
                              </span>
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={handleRetryLastMessage}
                                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 hover:from-rose-700 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>ลองส่งคำสั่งเดิมซ้ำทันที (ไม่ต้องแนบรูปใหม่)</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="text-[11px] text-slate-400">
                                พิมพ์สั่งแก้เฉพาะจุดหรือกดปุ่มลัดด้านล่างต่อได้เลยค่ะ
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  copyToClipboardSafe(
                                    msg.text || '',
                                    () => {
                                      setCopiedMsgId(msg.id);
                                      setTimeout(() => setCopiedMsgId(null), 2000);
                                    },
                                    () => addToast('คัดลอกไม่สำเร็จ', 'warning')
                                  );
                                }}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                                  isMsgCopied
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                              >
                                {isMsgCopied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>✅ คัดลอกคำตอบทั้งหมดแล้ว!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>คัดลอกคำตอบทั้งหมด</span>
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {isGenerating && (
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-rose-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Sparkles className="w-4 h-4 animate-spin" />
                  </div>
                  <div className="bg-white border border-rose-200 rounded-3xl rounded-tl-md px-5 py-4 shadow-sm max-w-xl">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-bounce" />
                        <span
                          className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce"
                          style={{ animationDelay: '0.15s' }}
                        />
                        <span
                          className="w-2 h-2 rounded-full bg-rose-500 animate-bounce"
                          style={{ animationDelay: '0.3s' }}
                        />
                      </div>
                      <span className="font-semibold text-xs sm:text-sm text-slate-700">
                        {loadingStepText}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          </section>

          {/* Bottom Multimodal Composer */}
          <section className="shrink-0 bg-white border-t border-slate-200 px-3 sm:px-6 py-2.5 sm:py-3.5 shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.08)] z-20">
            <div className="max-w-4xl mx-auto space-y-2.5">
              {/* Contextual Quick-Action Chips */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400 shrink-0 hidden sm:inline">
                  ⚡ ปุ่มลัด {activeSkill.code}:
                </span>
                <div
                  className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1"
                  style={{ scrollbarWidth: 'none' }}
                >
                  {(activeSkill.quickChips || []).map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handleQuickChipClick(chip)}
                      className="shrink-0 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 active:scale-95 disabled:opacity-50 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-rose-500 shrink-0" />
                      <span>{chip}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Collapsible Optional Structured Helper Inputs */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQuickFieldsOpen((o) => !o)}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      ตัวช่วยกรอกรายละเอียด {activeSkill.code} (ไม่บังคับ — เว้นว่างให้ครู AI คิดให้ได้)
                    </span>
                    {filledQuickCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-600 text-white font-bold">
                        กรอกแล้ว {filledQuickCount} ช่อง
                      </span>
                    )}
                  </span>
                  {quickFieldsOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {quickFieldsOpen && (
                  <div className="px-3.5 pb-3 pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(activeSkill.quickFields || []).map((field) => {
                      const val = currentQuickValues[field.id] || '';
                      return (
                        <div key={field.id} className="flex flex-col gap-1">
                          <label className="text-[11px] font-semibold text-slate-600">
                            {field.label}
                          </label>
                          {field.type === 'select' ? (
                            <select
                              value={val}
                              onChange={(e) =>
                                setQuickFieldValues((prev) => ({
                                  ...prev,
                                  [activeSkill.id]: {
                                    ...(prev[activeSkill.id] || {}),
                                    [field.id]: e.target.value
                                  }
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-rose-500"
                            >
                              {field.options.map((opt, oi) => (
                                <option key={oi} value={opt}>
                                  {opt || '— เลือก หรือเว้นว่างไว้ —'}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={val}
                              placeholder={field.placeholder || ''}
                              onChange={(e) =>
                                setQuickFieldValues((prev) => ({
                                  ...prev,
                                  [activeSkill.id]: {
                                    ...(prev[activeSkill.id] || {}),
                                    [field.id]: e.target.value
                                  }
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-rose-500"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Multi-Image Preview Strip (Horizontal Scroll for up to 10 Images + Clear All) */}
              {pendingImages.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-rose-700">
                      📸 แนบแล้ว {pendingImages.length}/10 รูป (เลื่อนซ้าย-ขวา หรือกด ← → เพื่อสลับลำดับได้ค่ะ)
                    </span>
                    {pendingImages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPendingImages([])}
                        className="text-rose-600 hover:text-rose-700 font-bold underline cursor-pointer"
                      >
                        ลบรูปที่แนบทั้งหมด
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5">
                  {pendingImages.map((img, idx) => {
                    const isKm16 = activeSkill.id === 'km16';
                    const badgeLabel = isKm16
                      ? idx === 0
                        ? 'รูปที่ 1: ภาพตั้งต้นวิดีโอ'
                        : `รูปที่ ${idx + 1}: ข้อมูลตะกร้า`
                      : idx === 0
                      ? 'รูปที่ 1: สินค้าอ้างอิงหลัก'
                      : `รูปที่ ${idx + 1}: ภาพเสริม`;
                    const badgeBg =
                      isKm16 && idx === 0
                        ? 'bg-violet-600 text-white'
                        : isKm16
                        ? 'bg-rose-600 text-white'
                        : idx === 0
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-900/85 text-white';

                    return (
                      <div
                        key={img.id}
                        className="relative w-28 h-24 sm:w-32 sm:h-28 rounded-2xl overflow-hidden border-2 border-rose-200 bg-white shadow-sm shrink-0"
                      >
                        <img
                          src={img.previewUrl}
                          alt={badgeLabel}
                          onClick={() => setLightboxUrl(img.previewUrl)}
                          className="w-full h-full object-cover cursor-zoom-in"
                        />
                        <span
                          className={`absolute top-1.5 left-1.5 right-8 truncate px-2 py-0.5 rounded-lg text-[10px] font-bold shadow-sm ${badgeBg}`}
                        >
                          {badgeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-md cursor-pointer"
                          title="ลบรูปนี้"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>

                        {pendingImages.length > 1 && (
                          <div className="absolute bottom-1 inset-x-1 flex items-center justify-between pointer-events-none">
                            {idx > 0 ? (
                              <button
                                type="button"
                                onClick={() => swapImage(idx, -1)}
                                className="pointer-events-auto w-6 h-6 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                                title="สลับไปก่อนหน้า"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                            ) : (
                              <span />
                            )}
                            {idx < pendingImages.length - 1 ? (
                              <button
                                type="button"
                                onClick={() => swapImage(idx, 1)}
                                className="pointer-events-auto w-6 h-6 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                                title="สลับไปถัดไป"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <span />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                </div>
              )}

              {/* Input Bar */}
              <div className="flex items-end gap-2 bg-slate-50 border-2 border-slate-200 focus-within:border-rose-500 focus-within:bg-white rounded-2xl p-2 transition">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    processIncomingFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 shrink-0 flex items-center gap-1.5 font-semibold text-xs sm:text-sm transition active:scale-95 cursor-pointer"
                  title="แนบรูปสินค้า/นางแบบ/หน้าช่อง (สูงสุด 10 รูป หรือกด Ctrl+V)"
                >
                  <ImagePlus className="w-5 h-5" />
                  <span className="hidden sm:inline">แนบรูป</span>
                  {pendingImages.length > 0 && (
                    <span className="text-[11px] font-bold bg-rose-600 text-white px-1.5 py-0.2 rounded-full">
                      {pendingImages.length}/10
                    </span>
                  )}
                </button>

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={userInput}
                  onChange={(e) => {
                    setUserInput(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 144)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 768) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={`พิมพ์ข้อมูลสำหรับ ${activeSkill.code} หรือวางรูป (Ctrl+V) แล้วกดส่งได้เลยค่ะ...`}
                  className="flex-1 bg-transparent resize-none max-h-36 py-2.5 px-2 text-sm sm:text-base text-slate-800 placeholder-slate-400 focus:outline-none leading-relaxed"
                />

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleSendMessage()}
                  className="px-4 sm:px-5 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 hover:from-rose-700 hover:to-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm shrink-0 flex items-center gap-2 shadow-md shadow-rose-500/20 transition active:scale-95 cursor-pointer"
                >
                  <span>ส่งคำสั่ง</span>
                  <Send className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span>
                  รองรับลากวางรูป (Drag & Drop) หรือกด Ctrl+V วางภาพแคปหน้าจอได้สูงสุด 10 รูป
                </span>
                <span className="hidden sm:inline">KruMay KM1 – KM19 Official Studio</span>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* MODAL 1: Usage Guide ONLY (No Secret System Prompt Exposure!) */}
      {guideModalOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setGuideModalOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="bg-white w-full max-w-xl max-h-[88dvh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-rose-50 to-indigo-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 text-white font-bold text-xs sm:text-sm shrink-0">
                  {activeSkill.code}
                </span>
                <h3 className="font-bold text-base sm:text-lg text-slate-900 truncate">
                  {activeSkill.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center border border-slate-200 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <h4 className="font-bold text-sm sm:text-base text-slate-800 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-rose-500" />
                <span>ขั้นตอนการใช้งาน {activeSkill.code} ให้ได้ผลลัพธ์ปังที่สุด</span>
              </h4>
              <div className="space-y-3 text-sm text-slate-700 bg-rose-50/50 border border-rose-100 rounded-2xl p-4">
                {(activeSkill.guideSteps || []).map((step, i) => (
                  <div key={i} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-rose-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <p className="leading-relaxed">{step}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer"
              >
                เข้าใจแล้ว เริ่มลุยเลย!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Reset Skill Chat Confirmation */}
      {resetModalOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setResetModalOpen(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 p-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <RotateCcw className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-lg text-slate-900">
              ล้างแชทเริ่มสินค้าใหม่ ({activeSkill.code})?
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              ประวัติการคุยปัจจุบันของ <strong>{activeSkill.title}</strong> จะถูกล้างเพื่อเริ่มสินค้าชิ้นใหม่ (ประวัติใน Skill อื่นๆ อีก 16 ตัวจะยังคงอยู่ครบค่ะ)
            </p>
            <div className="flex items-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={confirmResetCurrentSkill}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-md shadow-rose-500/20 cursor-pointer"
              >
                เริ่มสินค้าใหม่เลย
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Student Personal Gemini API Key Manager */}
      {apiModalOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setApiModalOpen(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
                <Key className="w-5 h-5 text-emerald-600" />
                <span>ตั้งค่าคีย์ Gemini ส่วนตัวของคุณ</span>
              </h3>
              <button
                type="button"
                onClick={() => setApiModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              ระบบใช้ API Key ฟรีจากบัญชี Google AI Studio ของคุณโดยตรง เพื่อให้ใช้งานได้รวดเร็วไม่แย่งโควตากับเพื่อนในคลาสค่ะ
            </p>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 truncate">
                  คีย์ที่ผูกอยู่: <span className="font-mono">{maskApiKey(studentApiKey)}</span>
                </span>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  <span>เปิด Google AI Studio</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {studentApiKey && (
                <div
                  className={`rounded-xl px-3 py-2.5 border flex items-start justify-between gap-2 ${
                    studentKeyTier === 'paid'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="text-xs leading-relaxed">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>
                        {studentKeyTier === 'paid'
                          ? '👑 สถานะคีย์: Paid Tier (ผูกบัตรชำระเงินแล้ว)'
                          : '🟢 สถานะคีย์: Free Tier (ใช้งานฟรี 0 บาท)'}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {studentKeyTier === 'paid'
                        ? 'วิ่งบนท่อ VIP ความเร็วสูง ไม่ติดคิวเต็มตอนดึก (คิดตามจริงประหยัดสุดแนะนำเลือกโหมด 3.5 / 3.1 Flash-Lite ~7–11 สตางค์/ครั้งค่ะ)'
                        : 'ไม่เสียเงิน 100% ค่ะ! (หากวันไหนกดรัวหรือคนใช้แน่นตอนดึก สามารถผูกบัตรอัปเกรดคีย์ใน AI Studio แล้วกดปุ่มเช็กสถานะซ้ำได้เลยค่ะ)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={recheckingTier}
                    onClick={() => refreshKeyTierStatus(studentApiKey, true)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                    title="กดเช็กสถานะใหม่ (เผื่อเพิ่งไปผูกบัตรหรือยกเลิกผูกบัตรใน Google AI Studio)"
                  >
                    <RotateCcw className={`w-3 h-3 ${recheckingTier ? 'animate-spin' : ''}`} />
                    <span>{recheckingTier ? 'กำลังเช็ก...' : 'เช็กซ้ำ'}</span>
                  </button>
                </div>
              )}
            </div>

            <input
              type="password"
              value={modalKeyDraft}
              onChange={(e) => setModalKeyDraft(e.target.value)}
              placeholder="วางคีย์ใหม่ที่ขึ้นต้นด้วย AIza... หรือ AQ..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500"
            />

            {modalKeyError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {modalKeyError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem(STORAGE_STUDENT_KEY);
                    localStorage.removeItem(STORAGE_STUDENT_KEY_TIER);
                  } catch (_) {}
                  setStudentApiKey('');
                  setStudentKeyTier('');
                  setModalKeyDraft('');
                  setLoginKeyInput('');
                  setApiModalOpen(false);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-600 text-xs font-semibold cursor-pointer"
              >
                ลบคีย์เดิมในเครื่อง
              </button>
              <button
                type="button"
                disabled={modalVerifying}
                onClick={handleSaveModalKey}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 hover:from-rose-700 hover:to-violet-700 disabled:opacity-60 text-white font-bold text-xs sm:text-sm cursor-pointer"
              >
                {modalVerifying ? 'กำลังตรวจสอบ...' : 'ตรวจสอบและบันทึกคีย์ ✅'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Complete Per-Click Baht Pricing & Non-Congested VIP Model Selector */}
      {modelGuideModalOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setModelGuideModalOpen(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-slate-900/65 backdrop-blur-sm"
        >
          <div className="bg-white w-full max-w-3xl max-h-[90dvh] rounded-3xl shadow-2xl border border-rose-100 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-rose-600 via-pink-500 to-violet-600 text-white flex items-center justify-between gap-3">
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold mb-1">
                  💰 ตารางเทียบเรตราคาต่อคลิก (บาท) & โหมดท่อลื่นไม่ต้องแย่งคิวกับใคร
                </span>
                <h3 className="font-bold text-base sm:text-lg">
                  เลือกโมเดลที่ใช่ — แตะที่การ์ดเพื่อสลับใช้งานได้ทันทีค่ะ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModelGuideModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {/* Current Student Key Banner inside Modal */}
              <div
                className={`p-3.5 rounded-2xl border text-xs sm:text-sm leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
                  studentKeyTier === 'paid'
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                }`}
              >
                <div>
                  <strong>สถานะคีย์ปัจจุบันของคุณ:</strong>{' '}
                  {studentKeyTier === 'paid' ? (
                    <span>
                      👑 <strong>Paid Tier (ผูกบัตรแล้ว)</strong> — ปลดล็อกครบทุกโมเดลทั้งท่อประหยัด (~0.08–0.12฿/คลิก) และท่อด่วน VIP ไร้คนแย่งคิวค่ะ!
                    </span>
                  ) : (
                    <span>
                      🟢 <strong>Free Tier (ใช้งานฟรี 0 บาท/คลิก)</strong> — แนะนำเลือก{' '}
                      <strong>&ldquo;🔄 อัตโนมัติ&rdquo;</strong> (ระบบสลับหาโควตาฟรีให้เอง) หรือ{' '}
                      <strong>&ldquo;💨 3.1 Flash-Lite&rdquo;</strong> จะลื่นที่สุดไม่ติดคิวตอนดึกค่ะ!
                    </span>
                  )}
                </div>
              </div>

              {/* ZONE 1: Standard & Fast-Lane Free/Paid */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-xs sm:text-sm text-emerald-800 uppercase tracking-wide flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>
                    {studentKeyTier === 'paid'
                      ? 'เมนูคีย์ Paid: เรียงจากถูก → แพง (ราคาต่อคลิกโดยประมาณ ราคาจริงแจ้งใต้ทุกคำตอบ)'
                      : 'เมนูคีย์ฟรี: ทุกรุ่น 0 บาท/คลิก (แต่ละรุ่นมีโควตาฟรีของตัวเอง)'}
                  </span>
                </h4>
                <div className="space-y-2.5">
                  {getMenuModels(studentKeyTier).map((item) => {
                    const isSelected = preferredModel === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setPreferredModel(item.id);
                          setModelGuideModalOpen(false);
                          addToast(`เลือกโหมด ${item.badge} เรียบร้อยค่ะ`, 'success');
                        }}
                        className={`p-4 rounded-2xl border-2 transition cursor-pointer ${
                          isSelected
                            ? 'border-rose-500 bg-rose-50/40 shadow-sm'
                            : 'border-slate-200 hover:border-emerald-300 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <span className="font-bold text-sm sm:text-base text-slate-900">
                            {item.badge}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {studentKeyTier === 'paid' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                                💳 {getPaidPriceText(item)}
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                {item.freePriceLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-xs font-semibold text-indigo-700 mb-1">{item.speedTag}</p>
                        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                          <strong>เหมาะกับ:</strong> {item.bestFor}
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-relaxed">
                          📌 {item.detail}
                        </p>
                        {isSelected && (
                          <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-rose-600">
                            <Check className="w-4 h-4" />
                            <span>กำลังใช้งานโหมดนี้อยู่ค่ะ</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ZONE 2: Dedicated Paid VIP (Zero Free-Tier Crowd!) */}
              {MODEL_CATALOG_GUIDE.some((m) => m.zone === 'vip_paid') && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <h4 className="font-bold text-xs sm:text-sm text-amber-900 uppercase tracking-wide flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span>โซนที่ 2: ท่อด่วน VIP เฉพาะคีย์ผูกบัตร Paid (แยกเซิร์ฟเวอร์ขาดจากสายฟรี ไม่ต้องแย่งคิวกับใคร 100%!)</span>
                </h4>
                <div className="space-y-2.5">
                  {MODEL_CATALOG_GUIDE.filter((m) => m.zone === 'vip_paid').map((item) => {
                    const isSelected = preferredModel === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setPreferredModel(item.id);
                          setModelGuideModalOpen(false);
                          addToast(`เลือกโหมด VIP: ${item.badge} เรียบร้อยค่ะ`, 'success');
                        }}
                        className={`p-4 rounded-2xl border-2 transition cursor-pointer ${
                          isSelected
                            ? 'border-amber-500 bg-amber-50/60 shadow-sm'
                            : 'border-amber-200/80 hover:border-amber-400 bg-amber-50/20'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <span className="font-bold text-sm sm:text-base text-slate-900">
                            {item.badge}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white shadow-sm">
                            👑 {item.paidPriceLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-amber-800 mb-1">{item.speedTag}</p>
                        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                          <strong>เหมาะกับ:</strong> {item.bestFor}
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-relaxed">
                          📌 {item.detail}
                        </p>
                        {isSelected && (
                          <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                            <Check className="w-4 h-4" />
                            <span>กำลังใช้งานโหมด VIP นี้อยู่ค่ะ</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              <div className="p-3.5 rounded-2xl bg-slate-100 border border-slate-200 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                ℹ️ <strong>วิธีคิดเรตราคาต่อคลิก:</strong> คำนวณจากปริมาณการใช้งานจริงเฉลี่ยต่อการกดสร้างสคริปต์+พรอมต์ 1 ครั้งในสตูดิโอครูเมย์ (ข้อความคำสั่งสกิล + รูปสินค้า 1–3 รูป ~3,200 Input Tokens และผลลัพธ์ ~1,000–1,850 Output Tokens ที่เรต 1 USD = 34.5 บาท) หากใช้ <strong>คีย์ฟรี (Free Tier)</strong> จะไม่มีการเรียกเก็บเงินใดๆ ทั้งสิ้น (0 บาท) ค่ะ
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setModelGuideModalOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm cursor-pointer"
              >
                ปิดหน้าต่างนี้
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Image Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Preview"
            className="max-w-full max-h-[88dvh] rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
