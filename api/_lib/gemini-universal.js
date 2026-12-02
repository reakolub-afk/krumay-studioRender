// 🌐 Universal Gemini API Engine v10
// รองรับครบทั้ง:
// 1) โหมดท่อไวไร้คิวค้าง (Smooth Lite Express: 3.5 Flash-Lite / 3.1 Flash-Lite / 4 Hydrogen)
// 2) โหมด VIP เฉพาะคีย์ผูกบัตร Paid (Priority Inference ลัดคิว + Gemini 3.1 Pro + Gemini 4 Neon/Carbon ไม่ต้องแย่งกับสายฟรี 100%)
// 3) ระบบตรวจจับสถานะคีย์ Free 0฿ vs Paid อัตโนมัติ

const retiredForNewUsersCache = new Set([
  "gemini-1.0-pro",
  "gemini-1.5-flash",
  "gemini-1.5-flash-8b",
  "gemini-1.5-pro",
  "gemini-2.0-flash",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash-exp",
  "gemini-2.0-flash-lite",
  "gemini-2.0-flash-lite-001",
  "gemini-3.1-flash-lite-preview",
  "gemini-2.5-pro",
  "gemini-pro",
  "gemini-pro-latest",
]);

export const PAID_ONLY_MODES = new Set([
  "vip-priority-express",
  "vip-gemini-3.5-flash-lite",
  "vip-gemini-3.1-flash-lite",
  "gemini-3.1-pro-preview",
  "gemini-4-neon",
]);

export function markModelRetiredForNewUsers(modelName = "") {
  const clean = String(modelName || "").replace(/^models\//, "").trim();
  if (clean) retiredForNewUsersCache.add(clean);
}

export function isModelKnownRetired(modelName = "") {
  const clean = String(modelName || "").replace(/^models\//, "").trim();
  return retiredForNewUsersCache.has(clean);
}

export function extractSuggestedModelFromError(errMsg = "", allowPro = false) {
  const m = String(errMsg || "").match(/(?:use|try)\s+models\/([A-Za-z0-9._\-]+)/i);
  if (!m || !m[1]) return null;
  const suggested = m[1].trim();
  if (!allowPro && /\bpro\b|-pro/i.test(suggested)) {
    const flashSibling = suggested.replace(/-pro/gi, "-flash");
    return flashSibling !== suggested ? flashSibling : null;
  }
  return suggested;
}

export function cleanSubmittedApiKey(rawInput = "") {
  let s = String(rawInput || "").trim();
  if (!s) return "";

  const headerMatch = s.match(/x-goog-api-key\s*:\s*([A-Za-z0-9._\-]{20,})/i);
  if (headerMatch && headerMatch[1]) {
    return headerMatch[1].trim();
  }
  const queryMatch = s.match(/[?&]key=([A-Za-z0-9._\-]{20,})/i);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1].trim();
  }
  const tokenMatch = s.match(/((?:AIza|AQ\.)[A-Za-z0-9._\-]{20,})/);
  if (tokenMatch && tokenMatch[1]) {
    return tokenMatch[1].trim();
  }

  s = s
    .replace(/^(?:GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY|KEY)\s*[:=]\s*/i, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, "");

  return s;
}

export function isPlausibleGeminiKey(cleanKey = "") {
  if (!cleanKey || cleanKey.length < 20 || cleanKey.length > 256) return false;
  if (/^KM\d{4,5}-/i.test(cleanKey) || /^KRUMAY/i.test(cleanKey)) return false;
  return /^[A-Za-z0-9._\-]+$/.test(cleanKey);
}

const keyCapabilityCache = new Map(); // keyHash -> { provider, freeModels, paidModels, cachedAt }
const CACHE_TTL_MS = 10 * 60 * 1000;

function shortKeyId(apiKey = "") {
  return `${apiKey.slice(0, 8)}_${apiKey.length}_${apiKey.slice(-4)}`;
}

// ลำดับคิวโมเดลแยกชัดเจนระหว่าง "โหมดมาตรฐาน/ท่อไว (ฟรี+Paid)" และ "โหมด VIP เฉพาะคีย์ Paid (ไม่มีสายฟรีมาแย่งคิว)"
// 🆓 ลำดับ "ล่าโควตาฟรี" สำหรับคีย์ฟรี: Google แยกโควตาฟรีเป็นรายโมเดล (ต่อโปรเจกต์)
// ถ้ารุ่นหนึ่งโควตาหมด อีกรุ่นยังมีโควตาของตัวเอง → สลับไล่หาให้อัตโนมัติ
// ทุกรุ่นในรายการรับรูปภาพได้ และตอบเป็นข้อความ (เหมาะกับงาน "ส่งรูป → ขอ Prompt สร้างภาพ/วิดีโอ")
// อ้างอิงหน้า pricing ของ Google (ธ.ค. 2026): ทุกรุ่นด้านล่างระบุ Free Tier = "Free of charge"
export const FREE_HUNT_CHAIN = [
  "gemini-3.5-flash-lite", // หลัก: เร็ว ถูก อ่านรูปดี
  "gemini-3-flash-preview", // อ่านรูปละเอียด เขียน Prompt ภาพ/วิดีโอเก่ง
  "gemini-3.1-flash-lite", // สำรองเบาๆ
  "gemini-3.5-flash", // เก่งขึ้นอีกขั้น (ฟรีได้ แต่ถ้าคีย์ Paid จะแพง จึงไม่อยู่ในสาย Paid)
  "gemini-3.8-flash", // เก่งสุดตระกูล Flash (โควตาฟรีต่อวันน้อย แต่แยกของตัวเอง)
  "gemini-3.6-flash", // รุ่นก่อน 3.8 (โควตาฟรีแยกของตัวเอง)
  "gemini-4-hydrogen", // Gemini 4 Hydrogen (เปิดตัว 12 พ.ย. 2026): มีโควตาฟรีของตัวเอง รับรูปได้ (ตั้งให้คิดน้อย = ตอบเร็วขึ้น)
  "gemma-4-31b-it", // Gemma 4: โควตาฟรีแยกต่างหาก รับรูปได้
  "gemma-4-26b-a4b-it",
  "gemini-2.5-flash", // ใช้ได้เฉพาะโปรเจกต์ที่เคยใช้รุ่นนี้มาก่อน (ถ้าไม่ได้ระบบข้ามเอง)
  "gemini-2.5-flash-lite",
];

// 💳 ลำดับสำหรับคีย์ Paid: เรียงจากถูกไปแพง และไม่ใส่รุ่นแพง (เช่น 3.5 Flash $9/1M output)
// Gemma ไม่อยู่ในสาย Paid เพราะ Google ระบุว่า Paid Tier = "Not available"
export const PAID_CHEAP_CHAIN = [
  "gemini-3.5-flash-lite", // ~0.12฿/คลิก
  "gemini-3.1-flash-lite", // ~0.08฿/คลิก
  "gemini-3-flash-preview", // ~0.16฿/คลิก
  "gemini-2.5-flash-lite", // ~0.03฿/คลิก (ถ้าโปรเจกต์มีสิทธิ์)
  "gemini-3.8-flash", // ~0.21฿/คลิก (โปรถึง 31 ธ.ค. 2026 แล้ว ~0.42฿)
  "gemini-3.6-flash", // ~0.21฿/คลิก (โปรถึง 31 ธ.ค. 2026 แล้ว ~0.42฿)
  "gemini-4-hydrogen", // ตัวสุดท้าย (แพงกว่า ~0.42–0.90฿/คลิก) ใช้เฉพาะตอนรุ่นถูกเต็มหมด — หน้าเว็บแจ้งราคาจริงทุกครั้ง
];

export const CASCADE_ORDERS = {
  "auto-free-hunt": FREE_HUNT_CHAIN,
  "gemini-3-flash-preview": ["gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  "gemma-4-31b-it": ["gemma-4-31b-it", "gemma-4-26b-a4b-it", "gemini-3.5-flash-lite"],
  // ⚡ ค่าเริ่มต้นแนะนำ: วิ่งเข้าท่อ Lite ความเร็วสูงที่เซิร์ฟเวอร์โล่งที่สุดของ Google ก่อนเสมอ ไม่ติดคิว 503!
  "smooth-lite-express": [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
  ],
  "auto-cascade": [
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-3-flash-preview",
  ],
  "gemini-3.5-flash-lite": [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  "gemini-3.1-flash-lite": [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
  ],
  "gemini-3.8-flash": [
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
  ],
  "gemini-4-hydrogen": [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.1-flash-lite",
  ],
  // 👑 โซน VIP เฉพาะคีย์ผูกบัตร Paid (ไม่แย่งโควตาสายฟรี + ยิง Priority Queue ลัดคิว!)
  "vip-priority-express": [
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite",
  ],
  // 👑 VIP Flash-Lite: ท่อเฉพาะคีย์ Paid (ไม่ส่งแฟล็ก Priority จึงคิดเรตปกติ ไม่แพงขึ้น)
  "vip-gemini-3.5-flash-lite": [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-4-hydrogen",
  ],
  "vip-gemini-3.1-flash-lite": [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-3.6-flash",
  ],
  "gemini-3.1-pro-preview": [
    "gemini-3.1-pro-preview",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
  ],
  "gemini-4-neon": [
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-4-argon",
    "gemini-3.1-pro-preview",
    "gemini-4-hydrogen",
  ],
};

function scoreFreeModelPriority(modelId = "") {
  const m = modelId.toLowerCase();
  const isPreviewOrAlias = m.includes("preview") || m.includes("exp") || m.includes("latest");

  if (!isPreviewOrAlias) {
    if (m === "gemini-3.5-flash-lite") return 99;
    if (m === "gemini-3.1-flash-lite") return 97;
    if (m === "gemini-4-hydrogen") return 96;
    if (m.startsWith("gemini-3.8")) return 95;
    if (m.startsWith("gemini-3.6")) return 93;
    if (m === "gemini-2.5-flash") return 88;
    if (m === "gemini-2.5-flash-lite") return 86;
  }

  if (m.startsWith("gemini-3.8")) return 78;
  if (m.startsWith("gemini-3.6")) return 76;
  if (m.startsWith("gemini-3.5")) return 74;
  if (m.startsWith("gemini-3-") || m.startsWith("gemini-3.")) return 70;
  if (m === "gemini-flash-latest" || m === "gemini-flash-lite-latest") return 65;
  return 50;
}

// คัดแยกโมเดลที่ใช้ได้จริงจาก ListModels เป็น 2 ตะกร้า: freeCapableModels และ paidVipModels
export function filterAndCategorizeModels(rawModels = []) {
  const freeObjs = [];
  const paidVipList = [];

  for (const m of rawModels) {
    const cleanId = String(m?.name || "").replace(/^models\//, "");
    const name = cleanId.toLowerCase();
    const methods = Array.isArray(m?.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];

    if (!methods.includes("generateContent")) continue;
    // Gemma 4 (โควตาฟรีแยก รับรูปได้) → ใส่ตะกร้าคีย์ฟรี
    if (name.startsWith("gemma-4") && name.endsWith("-it")) {
      freeObjs.push({ id: cleanId });
      continue;
    }
    if (!name.includes("gemini")) continue;
    if (
      name.startsWith("gemini-1.") ||
      name.startsWith("gemini-2.0") ||
      name.includes("-001") ||
      name.includes("8b") ||
      name.includes("gemma") ||
      name.includes("learnlm") ||
      name.includes("embedding") ||
      name.includes("imagen") ||
      name.includes("image") ||
      name.includes("veo") ||
      name.includes("tts") ||
      name.includes("audio") ||
      name.includes("live") ||
      name.includes("transcribe") ||
      name.includes("thinking") ||
      name.includes("robotics") ||
      name.includes("computer-use") ||
      name.includes("omni") ||
      name.includes("decision") ||
      name.includes("aqa") ||
      retiredForNewUsersCache.has(cleanId)
    ) {
      continue;
    }

    // กลุ่มโมเดล VIP เฉพาะคีย์ Paid (Pro / Gemini 4 Neon, Carbon, Argon)
    const isPaidOnlyFrontier =
      name.includes("3.1-pro") ||
      name.includes("3-pro") ||
      name.includes("4-neon") ||
      name.includes("4-carbon") ||
      name.includes("4-argon");

    if (isPaidOnlyFrontier) {
      paidVipList.push(cleanId);
      continue;
    }

    // กลุ่มโมเดลรองรับทั้งคีย์ฟรีและคีย์ Paid (ตระกูล Flash / Flash-Lite และ Gemini 4 Hydrogen)
    if ((name.includes("flash") && !name.includes("pro")) || name.includes("4-hydrogen")) {
      freeObjs.push({ id: cleanId });
    }
  }

  freeObjs.sort((a, b) => {
    const diff = scoreFreeModelPriority(b.id) - scoreFreeModelPriority(a.id);
    return diff !== 0 ? diff : b.id.localeCompare(a.id);
  });

  const hasConcrete = freeObjs.some(
    (x) => !x.id.includes("latest") && (x.id.startsWith("gemini-3") || x.id.startsWith("gemini-4") || x.id.startsWith("gemini-2.5"))
  );

  const freeModels = [];
  const seen = new Set();
  for (const item of freeObjs) {
    if (seen.has(item.id)) continue;
    if (hasConcrete && (item.id === "gemini-flash-latest" || item.id === "gemini-flash-lite-latest")) {
      continue;
    }
    seen.add(item.id);
    freeModels.push(item.id);
  }

  return {
    freeModels,
    paidVipModels: Array.from(new Set(paidVipList)),
  };
}

// คงฟังก์ชันชื่อเดิมไว้เผื่อจุดอื่นเรียกใช้งาน
export function filterAndSortModels(rawModels = []) {
  return filterAndCategorizeModels(rawModels).freeModels;
}

export async function probeAiStudioModels(apiKey) {
  const urls = [
    {
      url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
      headers: { "x-goog-api-key": apiKey },
    },
    {
      url: `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(
        apiKey
      )}`,
      headers: {},
    },
  ];

  let lastErr = "";
  let keyInvalid = false;

  for (const attempt of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const resp = await fetch(attempt.url, {
        method: "GET",
        headers: attempt.headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const { freeModels, paidVipModels } = filterAndCategorizeModels(data?.models || []);
        if (freeModels.length > 0 || paidVipModels.length > 0) {
          keyCapabilityCache.set(shortKeyId(apiKey), {
            provider: "aistudio",
            models: freeModels,
            paidVipModels,
            cachedAt: Date.now(),
          });
          return { ok: true, provider: "aistudio", models: freeModels, paidVipModels };
        }
      } else {
        const errData = await resp.json().catch(() => ({}));
        lastErr = errData?.error?.message || `HTTP ${resp.status}`;
        if (
          lastErr.includes("API key not valid") ||
          lastErr.includes("API_KEY_INVALID")
        ) {
          keyInvalid = true;
        }
      }
    } catch (e) {
      lastErr = e?.message || "Network error";
    }
  }

  return { ok: false, keyInvalid, error: lastErr };
}

export async function verifyUniversalGeminiKey(rawKeyInput = "") {
  const apiKey = cleanSubmittedApiKey(rawKeyInput);

  if (!apiKey) {
    return {
      ok: false,
      error: "กรุณาวาง Gemini API Key ก่อนกดยืนยันนะคะ",
    };
  }

  if (/^KM\d{4,5}-/i.test(apiKey)) {
    return {
      ok: false,
      error:
        "อันนี้เป็นรหัสเข้าห้องเรียนครูเมย์ค่ะ กรุณานำรหัส KM... ไปใส่ในช่องที่ 1 ด้านบน ส่วนช่องที่ 2 ให้กดปุ่มสีฟ้ารับคีย์จาก Google AI Studio มาวางนะคะ",
    };
  }

  if (!isPlausibleGeminiKey(apiKey)) {
    return {
      ok: false,
      error:
        "รูปแบบ API Key ไม่ถูกต้องค่ะ กรุณากดปุ่ม 'Copy key' จากหน้า Google AI Studio แล้วนำมาวางใหม่อีกครั้งนะคะ",
    };
  }

  const studioProbe = await probeAiStudioModels(apiKey);
  if (studioProbe.ok) {
    const tierInfo = await detectGeminiKeyBillingTier(apiKey, "aistudio");
    return {
      ok: true,
      cleanedKey: apiKey,
      provider: "aistudio",
      modelsCount: studioProbe.models.length,
      keyTier: tierInfo.tier,
      keyTierLabel: tierInfo.tierLabel,
    };
  }

  const vertexTestModels = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-2.5-flash",
  ];
  let lastErrorMsg = studioProbe.error || "";

  for (const modelName of vertexTestModels) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7500);
      const vResp = await fetch(
        `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
          modelName
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "ok" }] }],
            generationConfig: { maxOutputTokens: 2 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);

      // นับว่าเป็นคีย์ Google Cloud ก็ต่อเมื่อ Vertex ตอบสำเร็จจริงเท่านั้น (429/503 ยังไม่ยืนยันอะไร)
      if (vResp.ok) {
        const orderedVertex = [
          modelName,
          ...vertexTestModels.filter((m) => m !== modelName),
        ];
        keyCapabilityCache.set(shortKeyId(apiKey), {
          provider: "vertex",
          models: orderedVertex,
          paidVipModels: ["gemini-3.1-pro-preview", "gemini-4-neon", "gemini-4-carbon"],
          cachedAt: Date.now(),
        });
        return {
          ok: true,
          cleanedKey: apiKey,
          provider: "vertex",
          keyTier: "paid",
          keyTierLabel: "Paid (Google Cloud)",
        };
      }

      const vData = await vResp.json().catch(() => ({}));
      const vMsg = String(vData?.error?.message || "");
      // ถ้าฝั่ง Google Cloud แค่ไม่ได้เปิดใช้ ให้แสดงข้อความของ AI Studio แทน (ตรงกับปัญหาจริงมากกว่า)
      const vDisabled = /has not been used in project|it is disabled|service_disabled|aiplatform\.googleapis\.com/i.test(vMsg);
      if (vMsg && !(vDisabled && lastErrorMsg)) lastErrorMsg = vMsg;
    } catch {
      // ลองตัวถัดไป
    }
  }

  const fallbackChatModels = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-2.5-flash",
  ];

  for (const modelName of fallbackChatModels) {
    for (const apiVer of ["v1beta", "v1"]) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/${apiVer}/models/${encodeURIComponent(
            modelName
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: "ok" }] }],
              generationConfig: { maxOutputTokens: 2 },
            }),
            signal: controller.signal,
          }
        );
        clearTimeout(timer);

        if (resp.ok || resp.status === 429 || resp.status === 503) {
          keyCapabilityCache.set(shortKeyId(apiKey), {
            provider: "aistudio",
            models: fallbackChatModels,
            paidVipModels: ["gemini-3.1-pro-preview", "gemini-4-neon", "gemini-4-carbon"],
            cachedAt: Date.now(),
          });
          const tierInfo = await detectGeminiKeyBillingTier(apiKey, "aistudio");
          return {
            ok: true,
            cleanedKey: apiKey,
            provider: "aistudio",
            keyTier: tierInfo.tier,
            keyTierLabel: tierInfo.tierLabel,
          };
        }

        const errData = await resp.json().catch(() => ({}));
        if (errData?.error?.message) lastErrorMsg = errData.error.message;
      } catch {
        // ลองต่อ
      }
    }
  }

  const lowerErr = String(lastErrorMsg || "").toLowerCase();
  if (lowerErr.includes("api_key_http_referrer_blocked") || lowerErr.includes("referer")) {
    return {
      ok: false,
      error:
        "คีย์นี้ถูกตั้งล็อกเว็บไซต์ (Website Restrictions) ไว้ใน Google Cloud ค่ะ แนะนำให้กดสร้างคีย์ใหม่แบบไม่ตั้งล็อกในหน้า aistudio.google.com/apikey นะคะ",
    };
  }
  if (lowerErr.includes("api_key_service_blocked") || lowerErr.includes("generative language api has not been used")) {
    return {
      ok: false,
      error:
        "โปรเจกต์ของคีย์นี้ยังไม่ได้เปิดใช้งาน Generative Language API ค่ะ แนะนำให้กดปุ่มสีฟ้าเข้า aistudio.google.com/apikey แล้วกด 'Create API key in new project' ใหม่ได้เลยค่ะ",
    };
  }
  if (lowerErr.includes("api key not valid") || lowerErr.includes("api_key_invalid")) {
    return {
      ok: false,
      error:
        "API Key นี้ไม่ถูกต้องหรือถูกลบไปแล้วค่ะ กรุณากดปุ่ม 'Copy key' จากหน้า Google AI Studio มาวางใหม่อีกครั้งนะคะ",
    };
  }

  return {
    ok: false,
    error: `ไม่สามารถใช้งานคีย์นี้ได้ (${
      lastErrorMsg || "ตรวจสอบไม่ผ่าน"
    }) กรุณากดสร้าง API Key ใหม่จากหน้า aistudio.google.com/apikey แล้วคัดลอกมาวางอีกครั้งค่ะ`,
  };
}

export async function buildSmartModelPlan(apiKey, preferredModel = "smooth-lite-express") {
  const isPaidVipMode = PAID_ONLY_MODES.has(preferredModel);
  const usePriorityTier = preferredModel === "vip-priority-express";

  const desiredOrder = (
    CASCADE_ORDERS[preferredModel] || CASCADE_ORDERS["smooth-lite-express"]
  ).filter((m) => !isModelKnownRetired(m));

  const kid = shortKeyId(apiKey);
  let cached = keyCapabilityCache.get(kid);

  if (!cached || Date.now() - cached.cachedAt > CACHE_TTL_MS) {
    if (apiKey.startsWith("AQ.")) {
      await verifyUniversalGeminiKey(apiKey);
    } else {
      await probeAiStudioModels(apiKey);
    }
    cached = keyCapabilityCache.get(kid);
  }

  if (cached && Array.isArray(cached.models)) {
    const cleanFree = cached.models.filter((m) => !isModelKnownRetired(m) && !m.includes("pro"));
    const cleanPaidVip = Array.isArray(cached.paidVipModels) ? cached.paidVipModels : [];

    // กรณีเลือกโหมด VIP สำหรับคีย์ผูกบัตร (เช่น Gemini 3.1 Pro หรือ Gemini 4 Neon/Carbon)
    if (isPaidVipMode && !usePriorityTier) {
      const allAvailableForPaid = new Set([...cleanPaidVip, ...cleanFree]);
      const matchedPaid = desiredOrder.filter((m) => allAvailableForPaid.has(m));
      // เตรียมโมเดลท่อไวสำรองต่อท้ายไว้เสมอ เผื่อนักเรียนเผลอใช้คีย์ฟรีกดเลือก จะได้สลับช่วยอัตโนมัติไม่พัง!
      const safetyFreeTail = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"].filter(
        (m) => cleanFree.includes(m) && !matchedPaid.includes(m)
      );
      const finalVipModels =
        matchedPaid.length > 0
          ? [...matchedPaid, ...safetyFreeTail]
          : [...desiredOrder, ...safetyFreeTail];

      return {
        providerHint: cached.provider === "vertex" ? "vertex" : "aistudio",
        models: Array.from(new Set(finalVipModels)).slice(0, 8),
        isPaidVipMode: true,
        usePriorityTier: false,
      };
    }

    // กรณีโหมดมาตรฐาน / Smooth Lite Express / VIP Priority Express
    const wantsLiteFirst =
      preferredModel === "smooth-lite-express" ||
      preferredModel === "vip-priority-express" ||
      String(preferredModel || "").includes("lite");

    const availSet = new Set(cleanFree);
    const matched = desiredOrder.filter((m) => availSet.has(m));
    let extras = cleanFree.filter((m) => !matched.includes(m));

    if (wantsLiteFirst) {
      extras.sort((a, b) => {
        const aLite = a.includes("lite") ? 0 : 1;
        const bLite = b.includes("lite") ? 0 : 1;
        if (aLite !== bLite) return aLite - bLite;
        return scoreFreeModelPriority(b) - scoreFreeModelPriority(a);
      });
    }

    const finalModels = [...matched, ...extras].slice(0, 8);
    if (finalModels.length > 0) {
      return {
        providerHint: cached.provider === "vertex" ? "vertex" : "aistudio",
        models: finalModels,
        isPaidVipMode,
        usePriorityTier,
      };
    }
  }

  return {
    // คีย์ AQ. = คีย์แบบใหม่ของ AI Studio (ลอง AI Studio ก่อน แล้วค่อย Google Cloud)
    providerHint: cached?.provider || (apiKey.startsWith("AQ.") ? "auto_aq" : "aistudio"),
    models: Array.from(new Set(desiredOrder)),
    isPaidVipMode,
    usePriorityTier,
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 52000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function makeSyntheticErrorResp(status, message) {
  return {
    resp: { ok: false, status },
    data: { error: { message } },
  };
}

export async function executeGenerateWithProvider({
  provider,
  modelName,
  apiKey,
  protectedInstruction,
  trimmedContents,
  timeoutMs = 52000,
  usePriorityTier = false,
}) {
  try {
    const lowerModel = String(modelName || "").toLowerCase();
    // โมเดลตระกูล Gemini 4 และ Pro มีการนับ Thinking Tokens รวมใน maxOutputTokens จึงเปิดเพดานเป็น 16,384 เพื่อไม่ให้สคริปต์ขาดตอน
    const maxTokens =
      lowerModel.startsWith("gemini-4") || lowerModel.includes("pro") ? 16384 : 8192;
    // Gemini 4: ค่าเริ่มต้นของ Hydrogen คือคิดระดับ high (ช้า+เปลือง) → ตั้ง low ให้ตอบเร็วและถูกลง
    // (Gemini 4 ไม่รองรับระดับ minimal และไม่รองรับ thinking_budget แบบเดิม)
    const isGemini4 = lowerModel.startsWith("gemini-4");
    // 3.8 / 3.6 Flash คิดระดับ medium เป็นค่าเริ่มต้น → ตั้ง low ให้ตอบเร็วและประหยัด (ค่าคิดนับเป็น output)
    const isThinkingFlash = lowerModel.startsWith("gemini-3.8-flash") || lowerModel.startsWith("gemini-3.6-flash");
    const genConfig = isGemini4
      ? { maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: "low" } }
      : isThinkingFlash
      ? { temperature: 0.7, maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: "low" } }
      : { temperature: 0.7, maxOutputTokens: maxTokens };

    if (provider === "vertex") {
      const endpoint = `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const payload = {
        systemInstruction: {
          role: "system",
          parts: [{ text: protectedInstruction }],
        },
        contents: trimmedContents,
        generationConfig: genConfig,
      };
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(payload),
        },
        timeoutMs
      );
      const data = await resp.json().catch(() => ({}));
      return { resp, data, priorityUsed: false };
    }

    // Google AI Studio (generativelanguage.googleapis.com/v1beta)
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const basePayload = {
      systemInstruction: {
        parts: [{ text: protectedInstruction }],
      },
      contents: trimmedContents,
      generationConfig: genConfig,
    };

    const firstPayload = usePriorityTier
      ? { ...basePayload, serviceTier: "priority" }
      : basePayload;

    let priorityUsed = Boolean(usePriorityTier);
    let resp = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(firstPayload),
      },
      timeoutMs
    );
    let data = await resp.json().catch(() => ({}));

    // หากส่ง serviceTier: "priority" แล้วคีย์ยังเป็น Tier 1 หรือ Free (400/403/429 เรื่อง priority/serviceTier) ให้สลับส่งแบบ Standard ทันทีโดยไม่เสียจังหวะ!
    if (!resp.ok && usePriorityTier) {
      const pErr = String(data?.error?.message || "").toLowerCase();
      // ท่อ Priority ของ Google มีลิมิตแยกต่ำกว่าปกติ (ค่าเริ่มต้น ~0.3 เท่า) → ถ้าโดน 429/503 ให้ยิงซ้ำแบบปกติทันที
      if (
        resp.status === 429 ||
        resp.status === 503 ||
        resp.status === 400 ||
        resp.status === 403 ||
        pErr.includes("servicetier") ||
        pErr.includes("service_tier") ||
        pErr.includes("priority") ||
        pErr.includes("tier 2")
      ) {
        priorityUsed = false;
        resp = await fetchWithTimeout(
          endpoint,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(basePayload),
          },
          timeoutMs
        );
        data = await resp.json().catch(() => ({}));
      }
    }

    if (resp.status === 400 && genConfig.thinkingConfig) {
      const tErr = String(data?.error?.message || "").toLowerCase();
      if (tErr.includes("thinking")) {
        delete genConfig.thinkingConfig; // Google ไม่รับค่าระดับการคิด → ยิงซ้ำแบบค่าเริ่มต้น
        resp = await fetchWithTimeout(
          endpoint,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ ...basePayload, generationConfig: genConfig }),
          },
          timeoutMs
        );
        data = await resp.json().catch(() => ({}));
      }
    }

    const errMsg = String(data?.error?.message || "").toLowerCase();
    if (
      resp.status === 400 &&
      (errMsg.includes("developer instruction is not enabled") ||
        errMsg.includes("system_instruction") ||
        errMsg.includes("systeminstruction"))
    ) {
      const mergedContents = trimmedContents.map((turn, idx) =>
        idx === 0
          ? {
              role: "user",
              parts: [{ text: protectedInstruction }, ...(turn.parts || [])],
            }
          : turn
      );
      resp = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: mergedContents,
            generationConfig: genConfig,
          }),
        },
        timeoutMs
      );
      data = await resp.json().catch(() => ({}));
    }

    return { resp, data, priorityUsed };
  } catch (err) {
    const isAbort =
      err?.name === "AbortError" ||
      String(err?.message || "").toLowerCase().includes("abort");
    return {
      ...makeSyntheticErrorResp(
        isAbort ? 504 : 503,
        isAbort
          ? `Model ${modelName} timed out while processing images`
          : `Network error calling ${modelName}: ${err?.message || "unknown"}`
      ),
      priorityUsed: false,
    };
  }
}

// ตรวจจับอัตโนมัติว่าคีย์ของนักเรียนเป็น Free (0 บาท) หรือ Paid (ผูกบัตรชำระเงินแล้ว)
const keyBillingTierCache = new Map();

export async function detectGeminiKeyBillingTier(apiKey = "", providerHint = "aistudio") {
  const cleanKey = cleanSubmittedApiKey(apiKey);
  if (!cleanKey) return { tier: "unknown", tierLabel: "ไม่ทราบสถานะ" };

  const kid = shortKeyId(cleanKey);
  const cached = keyBillingTierCache.get(kid);
  if (cached && Date.now() - cached.cachedAt < 30 * 60 * 1000) {
    return { tier: cached.tier, tierLabel: cached.label };
  }

  if (providerHint === "vertex") {
    const info = { tier: "paid", label: "Paid (Google Cloud)" };
    keyBillingTierCache.set(kid, { ...info, cachedAt: Date.now() });
    return { tier: info.tier, tierLabel: info.label };
  }

  let sawBusyWithoutFreeHint = false;
  // ใช้รุ่นที่ Google ระบุว่า Free Tier = "Not available" (ตอบได้ = คีย์ Paid)
  // (ตัดชื่อที่ไม่มีจริง/ปิดไปแล้วออก: gemini-4-neon, gemini-4-carbon, gemini-3-pro-preview)
  const paidProbeCandidates = ["gemini-3.1-pro-preview"];

  for (const proModel of paidProbeCandidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          proModel
        )}:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": cleanKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "1" }] }],
            generationConfig: { maxOutputTokens: 1 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);

      if (resp.ok) {
        const info = { tier: "paid", label: "Paid (ผูกบัตร/คิดตามจริง)" };
        keyBillingTierCache.set(kid, { ...info, cachedAt: Date.now() });
        return { tier: info.tier, tierLabel: info.label };
      }

      const errData = await resp.json().catch(() => ({}));
      const rawMsg = JSON.stringify(errData || {}).toLowerCase();
      const msgOnly = String(errData?.error?.message || "").toLowerCase();

      if (resp.status === 404 || msgOnly.includes("not found") || msgOnly.includes("no longer available")) {
        continue;
      }

      // 429 แบบกว้างๆ ("Resource has been exhausted") = เซิร์ฟเวอร์ Google แน่น ไม่ได้แปลว่าคีย์ฟรี
      // (เดิมนับเป็นคีย์ฟรีทันที ทำให้คีย์ Paid ถูกตรวจผิดเป็น Free ช่วงคนแน่น เช่น บ่าย 3 โมง)
      const saysFreeTier =
        rawMsg.includes("free_tier") ||
        rawMsg.includes("free tier") ||
        rawMsg.includes("limit: 0") ||
        rawMsg.includes("billing");
      if ((resp.status === 429 || resp.status === 503) && !saysFreeTier) {
        sawBusyWithoutFreeHint = true;
        continue;
      }

      if (resp.status === 403 || saysFreeTier || msgOnly.includes("quota")) {
        const info = { tier: "free", label: "Free (ฟรี 0 บาท)" };
        keyBillingTierCache.set(kid, { ...info, cachedAt: Date.now() });
        return { tier: info.tier, tierLabel: info.label };
      }
    } catch {
      // ลองตัวถัดไป
    }
  }

  if (sawBusyWithoutFreeHint) {
    // คีย์ฟรีจะโดน Google ตอบชัดเจนว่า free_tier / limit: 0 ถ้าไม่มีคำนี้เลย แปลว่าเป็นคีย์ Paid ที่เจอเซิร์ฟเวอร์แน่น
    const busyInfo = { tier: "paid", label: "Paid (ผูกบัตร/คิดตามจริง)" };
    keyBillingTierCache.set(kid, { ...busyInfo, cachedAt: Date.now() });
    return { tier: busyInfo.tier, tierLabel: busyInfo.label };
  }
  const fallbackInfo = { tier: "free", label: "Free (ฟรี 0 บาท)" };
  keyBillingTierCache.set(kid, { ...fallbackInfo, cachedAt: Date.now() });
  return { tier: fallbackInfo.tier, tierLabel: fallbackInfo.label };
}
