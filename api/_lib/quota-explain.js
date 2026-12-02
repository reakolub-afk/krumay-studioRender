// 🔎 แปลเหตุผลที่ Google ตอบ 429 ให้ครูและนักเรียนรู้ว่าติดอะไรจริงๆ
export function classifyQuota(text = "") {
  const t = String(text || "").toLowerCase();
  const retry = /retry in ([\d.]+)s|"retrydelay":\s*"(\d+)s?"/.exec(t);
  const retrySec = retry ? Math.ceil(Number(retry[1] || retry[2])) : 0;
  let kind = "unknown";
  // เช็ก "ต่อวัน" ก่อน "free_tier" เพราะข้อความโควตาฟรีรายวันของ Google มีคำว่า free_tier อยู่ด้วยเสมอ
  if (t.includes("limit: 0")) kind = "zero";
  else if (t.includes("perday") || t.includes("per day") || t.includes("requestsperday")) kind = "day";
  else if (t.includes("freetier") || t.includes("free_tier") || t.includes("free tier")) kind = "freetier";
  else if (t.includes("tokenspermin") || t.includes("tokens per min") || t.includes("inputtoken")) kind = "tpm";
  else if (t.includes("perminute") || t.includes("per minute")) kind = "rpm";
  else if (t.includes("resource exhausted") || t.includes("resource_exhausted") || t.includes("has been exhausted")) kind = "shared";
  return { kind, retrySec };
}

export const QUOTA_KIND_TEXT = {
  zero: "โมเดลนี้ยังไม่เปิดให้โปรเจกต์ของคีย์ใช้ (limit 0) — มักเป็นโปรเจกต์ยังไม่ผูกบัญชีเรียกเก็บเงินหรือยังไม่ถึงระดับที่ใช้โมเดลนี้ได้",
  freetier: "Google ยังมองโปรเจกต์ของคีย์นี้เป็นระดับ 'ฟรี' — คีย์อาจสร้างในโปรเจกต์ที่ไม่ได้ผูกบัญชีเรียกเก็บเงิน หรือเพิ่งผูกและยังไม่อัปเดต",
  day: "โควตา 'ต่อวัน' ของโมเดลนี้หมดแล้ว (รีเซ็ตเวลา 15:00 น. ไทย)",
  tpm: "ส่งข้อมูลเกินโควตา 'โทเค็นต่อนาที' (มักเกิดจากแนบรูปเยอะหรือส่งติดกัน)",
  rpm: "ส่งคำสั่งเกินโควตา 'จำนวนครั้งต่อนาที'",
  shared: "Google ตอบแบบกว้างว่า 'Resource exhausted' (ไม่ระบุว่าโควตาต่อนาที/ต่อวัน) — เกิดได้จากท่อส่วนกลางหนาแน่นชั่วคราว หรือโควตาของโปรเจกต์ที่คีย์นี้สังกัด",
  unknown: "Google ตอบว่าเกินโควตา (ไม่ระบุชนิด)",
};

export function buildQuotaMessage(items = []) {
  if (!items.length) {
    return "ขณะนี้ Google ตอบว่าเกินโควตาค่ะ พักรอประมาณ 15–20 วินาที แล้วกดส่งใหม่อีกครั้งนะคะ";
  }
  // รวมโมเดลที่ติดเหตุผลเดียวกันไว้บรรทัดเดียว ข้อความจะได้ไม่ยาว
  const groups = new Map();
  items.forEach((it) => {
    const c = classifyQuota(it.text);
    const g = groups.get(c.kind) || { models: [], retry: 0 };
    g.models.push(it.model);
    g.retry = Math.max(g.retry, c.retrySec);
    groups.set(c.kind, g);
  });
  const lines = Array.from(groups, ([kind, g]) => {
    const who = g.models.length > 2 ? `${g.models.slice(0, 2).join(", ")} และอีก ${g.models.length - 2} รุ่น` : g.models.join(", ");
    return `- ${who}: ${QUOTA_KIND_TEXT[kind]}${g.retry ? ` (Google ให้รอ ~${g.retry} วินาที)` : ""}`;
  });
  const kinds = new Set(items.map((it) => classifyQuota(it.text).kind));
  let advice = "ลองพักรอประมาณ 15–20 วินาที แล้วกดส่งใหม่ หรือลดจำนวนรูปที่แนบ";
  if (kinds.has("shared") && kinds.size === 1) {
    advice =
      items.length >= 3
        ? "ติดพร้อมกันหลายโมเดล แปลว่าน่าจะเป็นระดับคีย์/โปรเจกต์ ไม่ใช่โมเดลใดโมเดลหนึ่ง: เปิด aistudio.google.com/apikey เช็กว่าคีย์นี้อยู่ในโปรเจกต์ที่ผูกบัญชีเรียกเก็บเงินแล้ว (ขึ้น Paid) ถ้าไม่ใช่ ให้สร้างคีย์ใหม่ในโปรเจกต์นั้นแล้ววางใน 🔑 คีย์ของฉัน หรือรอ 30–60 วินาทีแล้วส่งใหม่"
        : "รอ 30–60 วินาทีแล้วกดส่งใหม่ หรือสลับไปเลือกโมเดลอื่นในเมนูด้านบน (เช่น 3.1 Flash-Lite)";
  }
  if (kinds.has("zero") || kinds.has("freetier")) {
    advice =
      "ตรวจที่ aistudio.google.com/apikey ว่าคีย์นี้อยู่ในโปรเจกต์ที่ผูกบัญชีเรียกเก็บเงินแล้ว (ขึ้น Paid/Tier 1) ถ้าเพิ่งผูกให้รอสักพัก หรือสร้างคีย์ใหม่ในโปรเจกต์ที่ผูกบัตรแล้ว";
  } else if (kinds.has("day")) {
    advice =
      "ระบบไล่สลับหาโควตาฟรีให้ครบทุกรุ่นแล้ว แต่โควตาฟรีของวันนี้หมด — รอรีเซ็ตเวลา 15:00 น. ไทย หรือเปลี่ยนไปใช้คีย์ Paid (ผูกบัตร) จะใช้ได้ทันที";
  } else if (kinds.has("tpm")) {
    advice = "ลดจำนวนรูปที่แนบต่อครั้ง หรือรอ 1 นาทีแล้วส่งใหม่";
  }
  let raw = "";
  if (kinds.has("unknown") || kinds.has("shared")) {
    const first = items.find((it) => ["unknown", "shared"].includes(classifyQuota(it.text).kind)) || items[0];
    raw = String(first.text || "")
      .replace(/(AIza[\w-]{10,}|AQ\.[\w.-]{10,})/g, "[key]")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220);
  }
  const rawLine = raw ? `\n\n🔎 ข้อความจาก Google: ${raw}` : "";
  return `ขณะนี้ Google ตอบว่าคีย์ของคุณเกินโควตาค่ะ\n\n${lines.join("\n")}\n\n👉 ${advice}${rawLine}`;
}

