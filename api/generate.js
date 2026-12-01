import { classifyQuota, buildQuotaMessage } from "./_lib/quota-explain.js";
import { verifySessionRequest, buildLogoutCookie } from "./_lib/auth.js";
import { SECRET_SKILLS } from "./_lib/skills-secret.js";
import {
  isPromptExtractionAttempt,
  buildProtectedSystemInstruction,
  sanitizeModelOutput,
} from "./_lib/guardrail.js";
import {
  cleanSubmittedApiKey,
  isPlausibleGeminiKey,
  buildSmartModelPlan,
  probeAiStudioModels,
  executeGenerateWithProvider,
  markModelRetiredForNewUsers,
  extractSuggestedModelFromError,
  isModelKnownRetired,
} from "./_lib/gemini-universal.js";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "4.5mb",
    },
  },
};

function getServerFallbackKeys() {
  const raw = process.env.GEMINI_API_KEY || "";
  return raw
    .split(",")
    .map((k) => cleanSubmittedApiKey(k))
    .filter(Boolean);
}

function sanitizeTurnParts(parts = []) {
  const clean = [];
  for (const p of parts) {
    if (!p || typeof p !== "object") continue;
    if (typeof p.text === "string" && p.text.length > 0) {
      clean.push({ text: p.text });
    } else if (p.inlineData && typeof p.inlineData.data === "string" && p.inlineData.data.length > 0) {
      let b64 = p.inlineData.data.trim();
      const commaIdx = b64.indexOf(",");
      if (b64.startsWith("data:") && commaIdx > -1) {
        b64 = b64.slice(commaIdx + 1);
      }
      b64 = b64.replace(/\s+/g, "");
      const rawMime = String(p.inlineData.mimeType || "image/jpeg").toLowerCase();
      const safeMime = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(rawMime)
        ? rawMime
        : "image/jpeg";
      if (b64.length > 20) {
        clean.push({
          inlineData: {
            mimeType: safeMime,
            data: b64,
          },
        });
      }
    }
  }
  return clean;
}

function isHighDemandError(status, errMsg = "") {
  const lower = String(errMsg || "").toLowerCase();
  return (
    status === 503 ||
    status === 502 ||
    status === 500 ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("unavailable") ||
    lower.includes("spikes in demand") ||
    lower.includes("try again later")
  );
}

function isPaidOnlyModelId(modelName = "") {
  const m = String(modelName || "").toLowerCase();
  return (
    m.includes("pro") ||
    m.includes("4-neon") ||
    m.includes("4-carbon") ||
    m.includes("4-argon")
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const requestStartedAt = Date.now();
  const VERCEL_SAFE_BUDGET_MS = 55000;

  // 1. ตรวจสอบรหัสเข้าใช้งานของนักเรียนจาก HttpOnly Cookie
  const session = await verifySessionRequest(req);
  if (!session.valid) {
    if (session.reason === "KICKED_NEW_DEVICE" || session.reason === "CODE_SUSPENDED") {
      res.setHeader("Set-Cookie", buildLogoutCookie(req));
    }
    return res.status(401).json({
      error:
        session.message ||
        "รหัสเข้าใช้งานของคุณหมดอายุหรือมีการล็อกอินซ้อนจากเครื่องอื่น กรุณาล็อกอินใหม่อีกครั้งค่ะ",
      code: session.reason || "UNAUTHORIZED",
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const {
      skillId,
      contents = [],
      studentApiKey = "",
      preferredModel = "smooth-lite-express",
      keyTier = "",
    } = body;

    // 2. ทำความสะอาดและตรวจสอบคีย์ของนักเรียน
    const cleanStudentKey = cleanSubmittedApiKey(studentApiKey);
    const fallbackKeys = getServerFallbackKeys();

    let orderedKeys = [];
    if (cleanStudentKey) {
      if (!isPlausibleGeminiKey(cleanStudentKey)) {
        return res.status(400).json({
          error:
            "รูปแบบ Gemini API Key ของคุณไม่ถูกต้อง กรุณากดปุ่ม 🔑 คีย์ของฉัน เพื่อวางคีย์จาก Google AI Studio ใหม่อีกครั้งนะคะ",
          code: "INVALID_STUDENT_KEY",
        });
      }
      orderedKeys = [cleanStudentKey];
    } else if (fallbackKeys.length > 0) {
      orderedKeys = fallbackKeys;
    } else {
      return res.status(400).json({
        error:
          "กรุณาวาง Gemini API Key ส่วนตัวของคุณก่อนเริ่มใช้งานนะคะ (กดปุ่ม 🔑 คีย์ของฉัน ด้านบนได้เลยค่ะ)",
        code: "MISSING_STUDENT_KEY",
      });
    }

    if (!skillId || !SECRET_SKILLS[skillId]) {
      return res.status(400).json({ error: "ไม่พบ Skill ที่เลือกค่ะ" });
    }

    if (!Array.isArray(contents) || contents.length === 0) {
      return res.status(400).json({ error: "กรุณาพิมพ์ข้อความหรือแนบรูปภาพก่อนกดส่งนะคะ" });
    }

    // 3. ตรวจจับการพิมพ์หลอกถามสูตรคำสั่งเบื้องหลัง (Anti-Prompt Leak)
    const lastTurn = contents[contents.length - 1];
    const lastUserText = (lastTurn?.parts || []).map((p) => p?.text || "").join(" ");
    if (isPromptExtractionAttempt(lastUserText)) {
      return res.status(200).json({
        reply:
          "ขออภัยค่ะ ระบบสงวนสิทธิ์สำหรับช่วยวิเคราะห์สินค้า คิดสคริปต์ และสร้าง Prompt ตามสูตรของครูเมย์เท่านั้นนะคะ 🌷 ส่งรูปสินค้าหรือรายละเอียดมาเริ่มทำคลิปได้เลยค่ะ!",
      });
    }

    // 4. ประกบสูตรลับของครูเมย์บน Server
    const protectedInstruction = buildProtectedSystemInstruction(SECRET_SKILLS[skillId]);

    let rawSlice = contents
      .slice(-10)
      .filter((c) => c && (c.role === "user" || c.role === "model") && Array.isArray(c.parts))
      .map((c) => ({ role: c.role, parts: sanitizeTurnParts(c.parts) }))
      .filter((c) => c.parts.length > 0);

    while (rawSlice.length > 0 && rawSlice[0].role !== "user") {
      rawSlice.shift();
    }

    const trimmedContents = [];
    for (const turn of rawSlice) {
      const prev = trimmedContents[trimmedContents.length - 1];
      if (prev && prev.role === turn.role) {
        prev.parts = [...prev.parts, ...turn.parts];
      } else {
        trimmedContents.push({ role: turn.role, parts: turn.parts });
      }
    }

    if (trimmedContents.length === 0) {
      return res.status(400).json({ error: "ไม่พบข้อความหรือรูปภาพที่ถูกต้อง กรุณาลองกดส่งใหม่อีกครั้งค่ะ" });
    }

    const totalImagesInRequest = trimmedContents.reduce(
      (sum, t) => sum + t.parts.filter((p) => Boolean(p.inlineData)).length,
      0
    );

    // 5. สร้างแผนลำดับโมเดลอัจฉริยะ (รองรับทั้งโหมดท่อไวมาตรฐาน และโหมด VIP เฉพาะคีย์ผูกบัตร)
    // ✅ เปิดเฉพาะ 2 รุ่น Flash-Lite (ถูกสุด ไม่ขึ้นราคาปี 2027) — เครื่องที่ยังเปิดหน้าเว็บเก่าค้างไว้แล้วส่งโหมดอื่นมา จะถูกปรับเป็น 3.5 Flash-Lite
    const allowedPreferred = (process.env.ALLOWED_PREFERRED_MODELS || "gemini-3.5-flash-lite,gemini-3.1-flash-lite")
      .split(",").map((m) => m.trim()).filter(Boolean);
    const safePreferredModel =
      allowedPreferred.includes("ALL") || allowedPreferred.includes(preferredModel) ? preferredModel : "gemini-3.5-flash-lite";
    const plan = await buildSmartModelPlan(orderedKeys[0], safePreferredModel);
    let modelCandidates = [...plan.models];
    const primaryTargetModel = modelCandidates[0];
    // 🎯 จำกัดโมเดลที่ใช้สลับ (ลดจำนวนคำขอต่อคลิก): โมเดลที่นักเรียนเลือก + รายการอนุญาตนี้ ไม่เกิน MAX_MODELS_PER_CLICK ตัว
    // ปรับได้ด้วย env ALLOWED_FALLBACK_MODELS=gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemini-3.8-flash (ใส่ ALL เพื่อปิดการจำกัด)
    const allowRaw = (process.env.ALLOWED_FALLBACK_MODELS || "gemini-3.5-flash-lite,gemini-3.1-flash-lite").trim();
    const allowAll = allowRaw.toUpperCase() === "ALL";
    const allowedSet = new Set(allowRaw.split(",").map((m) => m.trim()).filter(Boolean));
    // 👑 คีย์ Paid (โหมด VIP): สลับโมเดลรุ่นเสถียรได้มากขึ้น และไม่ยอมแพ้เร็วเมื่อ Google ตอบ 'Resource exhausted' แบบกว้าง
    // ดูจาก "ประเภทคีย์" เป็นหลัก (คีย์ Paid ได้สิทธิ์ลองซ้ำ/สลับรุ่นทุกโหมด) + โหมด VIP เดิม
    const isPaidMode = Boolean(plan.isPaidVipMode) || String(keyTier).toLowerCase() === "paid";
    const PAID_STABLE_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
    if (isPaidMode) PAID_STABLE_FALLBACKS.forEach((m) => allowedSet.add(m));
    const MAX_MODELS_PER_CLICK = isPaidMode
      ? Math.max(1, Number(process.env.MAX_MODELS_PER_CLICK_PAID) || 5)
      : Math.max(1, Number(process.env.MAX_MODELS_PER_CLICK) || 3);
    if (!allowAll) {
      modelCandidates = modelCandidates.filter((m) => allowedSet.has(m));
      if (modelCandidates.length === 0) modelCandidates = Array.from(allowedSet);
      if (isPaidMode) {
        PAID_STABLE_FALLBACKS.forEach((m) => {
          if (!modelCandidates.includes(m)) modelCandidates.push(m);
        });
      }
      modelCandidates = modelCandidates.slice(0, MAX_MODELS_PER_CLICK);
    }
    // ถ้าท่อ Priority ล้มไปแล้ว 1 ครั้ง ครั้งต่อไปยิงแบบปกติเลย (ไม่เสียเวลายิงซ้ำ 2 รอบต่อโมเดล)
    let priorityDisabled = false;
    const attemptedModels = new Set();
    const highDemandModels = [];
    const quotaHitModels = [];
    const quotaErrors = new Map(); // model -> ข้อความจริงจาก Google
    let accountWide429 = 0; // นับ 429 แบบทั้งคีย์/โปรเจกต์ที่ติดต่อกัน
    let stopCascade = false; // เจอ 429 ทั้งคีย์แล้ว หยุดไล่ลองโมเดลอื่น (ไม่งั้น 1 คลิกกินโควตาหลายเท่า)
    const MAX_ACCOUNT_429_BEFORE_STOP = 2;

    let lastErrorText = "";
    let lastStatus = 500;
    let sawTimeout504 = false;
    let sawHighDemand503 = false;
    let triedLiveProbe = false;
    let switchedDueToQuota = false;
    let downgradedFromPaidModel = false;
    const providerLock = new Map();

    for (let i = 0; i < modelCandidates.length; i++) {
      if (stopCascade) break;
      const modelName = modelCandidates[i];
      if (!modelName || attemptedModels.has(modelName) || isModelKnownRetired(modelName)) {
        continue;
      }
      if (!allowAll && (attemptedModels.size >= MAX_MODELS_PER_CLICK || (modelName !== primaryTargetModel && !allowedSet.has(modelName)))) {
        continue;
      }
      attemptedModels.add(modelName);

      const elapsedMs = Date.now() - requestStartedAt;
      const remainingBudgetMs = VERCEL_SAFE_BUDGET_MS - elapsedMs;
      if (remainingBudgetMs < 5500) {
        break;
      }

      const isHeavyFrontier = isPaidOnlyModelId(modelName);
      const perAttemptTimeoutMs = isHeavyFrontier
        ? Math.min(remainingBudgetMs - 1000, 44000)
        : attemptedModels.size === 1
        ? Math.min(remainingBudgetMs - 1000, totalImagesInRequest >= 5 ? 36000 : 30000)
        : Math.min(remainingBudgetMs - 800, 20000);

      for (const apiKey of orderedKeys) {
        let providersToTry = ["aistudio"];
        const locked = providerLock.get(apiKey);
        if (locked) {
          providersToTry = [locked];
        } else if (plan.providerHint === "vertex") {
          providersToTry = ["vertex", "aistudio"];
        } else if (plan.providerHint === "auto_aq" || apiKey.startsWith("AQ.")) {
          providersToTry = ["aistudio", "vertex"];
        }

        let keyConfirmedDead = false;
        let stepStatus = 500;
        let stepErrorText = "";
        let stepErrorDetails = "";

        for (let pIdx = 0; pIdx < providersToTry.length; pIdx++) {
          const provider = providersToTry[pIdx];
          const { resp, data, priorityUsed } = await executeGenerateWithProvider({
            provider,
            modelName,
            apiKey,
            protectedInstruction,
            trimmedContents,
            timeoutMs: Math.max(5000, perAttemptTimeoutMs),
            usePriorityTier: Boolean(plan.usePriorityTier) && !priorityDisabled,
          });
          if (plan.usePriorityTier && !priorityUsed) priorityDisabled = true;

          if (resp.ok) {
            providerLock.set(apiKey, provider);

            const rawReply = (data.candidates?.[0]?.content?.parts || [])
              .map((p) => p.text || "")
              .join("")
              .trim();

            if (!rawReply) {
              const finishReason =
                data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason;
              return res.status(200).json({
                reply: finishReason
                  ? `ระบบความปลอดภัยของ Google จำกัดเนื้อหาบางส่วน (${finishReason}) ลองปรับคำหรือรูปภาพเล็กน้อยแล้วกดส่งใหม่อีกครั้งนะคะ`
                  : "ไม่ได้รับข้อความตอบกลับจากระบบ กรุณากดส่งใหม่อีกครั้งค่ะ",
                modelUsed: modelName,
              });
            }

            return res.status(200).json({
              reply: sanitizeModelOutput(rawReply),
              modelUsed: modelName,
              priorityUsed: Boolean(priorityUsed),
              autoSwitched: modelName !== primaryTargetModel,
              switchedDueToQuota,
              downgradedFromPaidModel,
            });
          }

          stepStatus = resp.status;
          stepErrorText = data?.error?.message || `HTTP ${resp.status}`;
          try {
            stepErrorDetails = data?.error?.details ? JSON.stringify(data.error.details).slice(0, 1500) : "";
          } catch (_) {
            stepErrorDetails = "";
          }
          const lowerErr = stepErrorText.toLowerCase();

          if (lowerErr.includes("api_key_http_referrer_blocked") || lowerErr.includes("referer")) {
            return res.status(400).json({
              error:
                "คีย์ของคุณมีการตั้งล็อกเว็บไซต์ (HTTP Referrer Restriction) ไว้ค่ะ กรุณากดปุ่ม 🔑 คีย์ของฉัน แล้วสร้างคีย์ใหม่แบบไม่จำกัดเว็บไซต์จาก Google AI Studio นะคะ",
              code: "INVALID_STUDENT_KEY",
            });
          }

          const isKeyAuthRejected =
            (resp.status === 400 || resp.status === 401 || resp.status === 403) &&
            (stepErrorText.includes("API key not valid") ||
              stepErrorText.includes("API_KEY_INVALID") ||
              stepErrorText.includes("UNAUTHENTICATED") ||
              lowerErr.includes("invalid authentication"));

          if (isKeyAuthRejected) {
            if (pIdx < providersToTry.length - 1) {
              continue;
            }
            keyConfirmedDead = true;
            break;
          }

          if (lowerErr.includes("no longer available")) {
            markModelRetiredForNewUsers(modelName);
            const suggestedModel = extractSuggestedModelFromError(
              stepErrorText,
              Boolean(plan.isPaidVipMode)
            );
            if (suggestedModel && !attemptedModels.has(suggestedModel)) {
              modelCandidates.splice(i + 1, 0, suggestedModel);
            }
            providerLock.set(apiKey, provider);
            break;
          }

          if (resp.status === 429 || resp.status === 403 || resp.status === 404 || resp.status === 503 || resp.status === 504) {
            providerLock.set(apiKey, provider);
            break;
          }
        }

        if (keyConfirmedDead && orderedKeys.length === 1) {
          return res.status(400).json({
            error:
              "Gemini API Key ของคุณไม่ถูกต้องหรือถูกลบไปแล้ว กรุณากดปุ่ม 🔑 คีย์ของฉัน เพื่อวางคีย์ใหม่จาก Google AI Studio นะคะ",
            code: "INVALID_STUDENT_KEY",
          });
        }

        // กรณีเลือกโมเดลเฉพาะคีย์ Paid (เช่น 3.1 Pro / Gemini 4 Neon) แต่ใช้คีย์ฟรี (limit: 0 / billing required)
        // ให้สลับลงมาใช้ท่อไวสายฟรีตัวถัดไปในคิวอัตโนมัติโดยไม่เอาเข้าคิวยิงซ้ำให้เสียเวลา!
        const lowerStepErr = stepErrorText.toLowerCase();
        const isFreeKeyBlockedOnPaidModel =
          isPaidOnlyModelId(modelName) &&
          (stepStatus === 429 || stepStatus === 403) &&
          (lowerStepErr.includes("limit: 0") ||
            lowerStepErr.includes("free_tier") ||
            lowerStepErr.includes("free tier") ||
            lowerStepErr.includes("billing") ||
            lowerStepErr.includes("quota"));

        if (isFreeKeyBlockedOnPaidModel) {
          downgradedFromPaidModel = true;
          continue;
        }

        if (isHighDemandError(stepStatus, stepErrorText)) {
          sawHighDemand503 = true;
          if (!highDemandModels.includes(modelName)) {
            highDemandModels.push(modelName);
          }
          lastStatus = 503;
          lastErrorText = stepErrorText;
          continue;
        }

        if (stepStatus === 429) {
          quotaErrors.set(modelName, `${stepErrorText} ${stepErrorDetails}`);
          {
            const kind429 = classifyQuota(`${stepErrorText} ${stepErrorDetails}`).kind;
            // zero/freetier = เฉพาะโมเดลนั้น (สลับโมเดลได้) ส่วนแบบอื่นคือโควตาทั้งคีย์ → โมเดลอื่นจะติดเหมือนกัน
            if (kind429 === "zero" || kind429 === "freetier") accountWide429 = 0;
            // คีย์ Paid + Google ตอบกว้างๆ (ไม่ระบุว่าโควตาต่อนาที/ต่อวัน) = เซิร์ฟเวอร์ Google แน่น ไม่ใช่โควตาคีย์หมด → ลองโมเดลถัดไปต่อ
            else if (isPaidMode && (kind429 === "shared" || kind429 === "unknown")) accountWide429 = 0;
            else accountWide429 += 1;
            if (accountWide429 >= MAX_ACCOUNT_429_BEFORE_STOP) stopCascade = true;
          }
          switchedDueToQuota = true;
          if (!quotaHitModels.includes(modelName)) {
            quotaHitModels.push(modelName);
          }
          lastStatus = 429;
          continue;
        }

        if (stepStatus === 504) {
          sawTimeout504 = true;
        }

        if (!switchedDueToQuota && !sawHighDemand503) {
          lastStatus = stepStatus;
          lastErrorText = stepErrorText;
        }
      }

      if (!stopCascade && i === modelCandidates.length - 1 && !triedLiveProbe && orderedKeys[0]) {
        triedLiveProbe = true;
        const probed = await probeAiStudioModels(orderedKeys[0]);
        if (probed.ok && Array.isArray(probed.models)) {
          for (const dm of probed.models) {
            if (!modelCandidates.includes(dm) && !attemptedModels.has(dm) && !isModelKnownRetired(dm)) {
              modelCandidates.push(dm);
            }
          }
        }
      }
    }

    // 6. ระบบเข้าคิวรอสล็อตว่างอัตโนมัติ 3 ระลอก (Multi-Wave Anti-503 High Demand & 429 Retry!)
    let retryPool = Array.from(new Set([...highDemandModels, ...quotaHitModels]));
    let waveDelays = [1500, 2700, 4000];
    // 429 ที่ไม่มีทางหายใน 2–4 วินาที (limit 0 / โควตาฟรี / ต่อวัน) ไม่ต้องยิงซ้ำ
    retryPool = retryPool.filter((m) => {
      if (!quotaErrors.has(m)) return true;
      const k = classifyQuota(quotaErrors.get(m)).kind;
      return !(k === "zero" || k === "freetier" || k === "day");
    });
    if (isPaidMode && !stopCascade) {
      retryPool = retryPool.slice(0, 3); // ยิงซ้ำเฉพาะ 3 โมเดลแรก ไม่ให้นานเกินไป
    }
    if (stopCascade) {
      // โควตาทั้งคีย์: ลองซ้ำแค่ "โมเดลแรก" 1 ครั้ง หลังรอตามที่ Google แนะนำ (ไม่เกิน 10 วินาที) แทนการยิงซ้ำทุกโมเดล 3 ระลอก
      const firstErr = quotaErrors.get(retryPool[0]) || "";
      const { retrySec } = classifyQuota(firstErr);
      if (retrySec > 10) {
        retryPool = []; // ให้รอนานเกิน → บอกนักเรียนให้รอเอง ไม่ยิงซ้ำ
      } else {
        retryPool = retryPool.slice(0, 1);
        waveDelays = [Math.max(2500, (retrySec || 0) * 1000)];
      }
    }
    if (retryPool.length > 0) {
      const retryApiKey = orderedKeys[0];
      const retryProvider =
        providerLock.get(retryApiKey) || (plan.providerHint === "vertex" ? "vertex" : "aistudio");

      for (let wave = 0; wave < waveDelays.length; wave++) {
        const timeRemainingBeforeSleep = VERCEL_SAFE_BUDGET_MS - (Date.now() - requestStartedAt);
        if (timeRemainingBeforeSleep < waveDelays[wave] + 6500) {
          break;
        }

        const jitter = Math.floor(Math.random() * 450);
        await new Promise((r) => setTimeout(r, waveDelays[wave] + jitter));

        for (const retryModel of retryPool) {
          const leftMs = VERCEL_SAFE_BUDGET_MS - (Date.now() - requestStartedAt);
          if (leftMs < 6000) break;

          const { resp: retryResp, data: retryData, priorityUsed } =
            await executeGenerateWithProvider({
              provider: retryProvider,
              modelName: retryModel,
              apiKey: retryApiKey,
              protectedInstruction,
              trimmedContents,
              timeoutMs: Math.min(24000, leftMs - 800),
              usePriorityTier: Boolean(plan.usePriorityTier) && !priorityDisabled,
            });

          if (!retryResp.ok && retryResp.status === 429) {
            try {
              quotaErrors.set(
                retryModel,
                `${retryData?.error?.message || ""} ${JSON.stringify(retryData?.error?.details || []).slice(0, 1500)}`
              );
            } catch (_) {}
          }

          if (retryResp.ok) {
            const rawReply = (retryData.candidates?.[0]?.content?.parts || [])
              .map((p) => p.text || "")
              .join("")
              .trim();
            if (rawReply) {
              return res.status(200).json({
                reply: sanitizeModelOutput(rawReply),
                modelUsed: retryModel,
                priorityUsed: Boolean(priorityUsed),
                autoSwitched: retryModel !== primaryTargetModel,
                switchedDueToQuota: true,
                downgradedFromPaidModel,
              });
            }
          }
        }
      }
    }

    if (sawHighDemand503) {
      return res.status(503).json({
        error:
          "ขณะนี้เซิร์ฟเวอร์ Google Gemini ส่วนกลางมีผู้ใช้งานหนาแน่นชั่วคราวค่ะ แนะนำให้เลือกโหมด '⚡ ท่อไวลื่นปรู๊ด ไร้คิวค้าง (3.5/3.1 Flash-Lite)' ด้านบน หรือกดส่งซ้ำอีกครั้งนะคะ ✨",
      });
    }

    if (switchedDueToQuota || lastStatus === 429) {
      const items = Array.from(quotaErrors, ([model, text]) => ({ model, text }));
      console.warn("[quota-429]", JSON.stringify(items.map((i) => ({ m: i.model, k: classifyQuota(i.text).kind }))));
      return res.status(429).json({
        error: buildQuotaMessage(items),
        code: "QUOTA_EXCEEDED",
        quota: items.slice(0, 4).map((it) => ({
          model: it.model,
          kind: classifyQuota(it.text).kind,
          retrySec: classifyQuota(it.text).retrySec,
        })),
      });
    }

    if (sawTimeout504 || lastStatus === 504) {
      return res.status(504).json({
        error:
          "เซิร์ฟเวอร์ Google ใช้เวลาอ่านภาพนานกว่าปกติค่ะ กรุณากดส่งซ้ำอีกครั้ง หรือเลือกโหมด ⚡ ท่อไวลื่นปรู๊ด ด้านบนเพื่ออ่านรูปความเร็วสูงนะคะ",
      });
    }

    return res.status(502).json({
      error: `ไม่สามารถเชื่อมต่อ Gemini API ได้ในขณะนี้ (${lastErrorText}) กรุณาลองกดส่งใหม่อีกครั้งนะคะ`,
    });
  } catch (err) {
    return res.status(500).json({
      error: `เกิดข้อผิดพลาดในการประมวลผล (${err?.message || "Internal Error"}) กรุณาลองกดส่งใหม่อีกครั้งนะคะ`,
    });
  }
}
