import { maskServiceKey, sha256Hex } from "./security.js";

const OPERATION_TTL_SECONDS = {
  ldongCode2: 7 * 24 * 3600,
  areaBasedList2: 6 * 3600,
  searchKeyword2: 6 * 3600,
  detailCommon2: 24 * 3600,
  detailIntro2: 24 * 3600,
  detailInfo2: 24 * 3600,
  detailImage2: 24 * 3600,
};

export class AppError extends Error {
  constructor(statusCode, code, message, details = null, headers = {}) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export function kstTodayStr() {
  const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
  return nowKst.toISOString().slice(0, 10);
}

async function incrementUsage(db, usageDate, { upstream = 0, cacheHits = 0, stale = 0, errors = 0 }) {
  await db.query(
    `INSERT INTO public.api_usage_daily (usage_date, upstream_calls, cache_hits, stale_fallbacks, error_calls, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (usage_date) DO UPDATE SET
       upstream_calls = public.api_usage_daily.upstream_calls + $2,
       cache_hits = public.api_usage_daily.cache_hits + $3,
       stale_fallbacks = public.api_usage_daily.stale_fallbacks + $4,
       error_calls = public.api_usage_daily.error_calls + $5,
       updated_at = now()`,
    [usageDate, upstream, cacheHits, stale, errors]
  );
}

export async function getTodayUsage(db, env) {
  const today = kstTodayStr();
  const dailyLimit = Number.parseInt(env.TOUR_API_DAILY_LIMIT || "1000", 10);
  const softLimit = Number.parseInt(env.TOUR_API_SOFT_LIMIT || "900", 10);
  const res = await db.query(
    `SELECT upstream_calls, cache_hits, stale_fallbacks, error_calls
     FROM public.api_usage_daily WHERE usage_date = $1`,
    [today]
  );
  const row = res.rows[0] || {
    upstream_calls: 0,
    cache_hits: 0,
    stale_fallbacks: 0,
    error_calls: 0,
  };
  return {
    usageDate: today,
    upstreamCalls: row.upstream_calls,
    cacheHits: row.cache_hits,
    staleFallbacks: row.stale_fallbacks,
    errorCalls: row.error_calls,
    dailyLimit,
    softLimit,
    remainingSoftBudget: Math.max(0, softLimit - row.upstream_calls),
    serviceKeyConfigured: Boolean((env.TOUR_API_SERVICE_KEY || "").trim()),
  };
}

export async function buildCacheKey(operation, params) {
  const cleaned = {};
  for (const k of Object.keys(params).sort()) {
    if (k.toLowerCase() === "servicekey") continue;
    const v = params[k];
    if (v !== null && v !== undefined && String(v).trim() !== "") {
      cleaned[k] = String(v).trim();
    }
  }
  const canonical = JSON.stringify(cleaned);
  const key = await sha256Hex(`${operation}:${canonical}`);
  return { key, canonical };
}

export async function getCachedPayloadOnly(db, env, operation, extraParams) {
  const params = {
    MobileOS: env.TOUR_API_MOBILE_OS || "ETC",
    MobileApp: env.TOUR_API_MOBILE_APP || "TourBoardApp",
    _type: "json",
    ...extraParams,
  };
  const { key } = await buildCacheKey(operation, params);
  const res = await db.query(
    `SELECT payload_json FROM public.tour_api_cache WHERE cache_key = $1`,
    [key]
  );
  if (!res.rows.length) return null;
  try {
    return JSON.parse(res.rows[0].payload_json);
  } catch {
    return null;
  }
}

async function returnStaleOrThrow(db, cacheKey, err, recordError = false) {
  const today = kstTodayStr();
  const res = await db.query(
    `SELECT payload_json FROM public.tour_api_cache WHERE cache_key = $1`,
    [cacheKey]
  );
  if (res.rows.length) {
    await db.query(
      `UPDATE public.tour_api_cache SET hit_count = hit_count + 1, last_hit_at = now() WHERE cache_key = $1`,
      [cacheKey]
    );
    await incrementUsage(db, today, { stale: 1, errors: recordError ? 1 : 0 });
    return { payload: JSON.parse(res.rows[0].payload_json), cached: true, stale: true };
  }
  if (recordError) {
    await incrementUsage(db, today, { errors: 1 });
  }
  throw err;
}

export async function callTourOperation(db, env, operation, extraParams = {}) {
  const params = {
    MobileOS: env.TOUR_API_MOBILE_OS || "ETC",
    MobileApp: env.TOUR_API_MOBILE_APP || "TourBoardApp",
    _type: "json",
  };
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== null && v !== undefined && String(v).trim() !== "") {
      params[k] = String(v).trim();
    }
  }

  const { key: cacheKey, canonical: queryJson } = await buildCacheKey(operation, params);
  const today = kstTodayStr();

  // 1. Fresh cache check
  const freshRes = await db.query(
    `SELECT payload_json FROM public.tour_api_cache
     WHERE cache_key = $1 AND expires_at > now()`,
    [cacheKey]
  );
  if (freshRes.rows.length) {
    await db.query(
      `UPDATE public.tour_api_cache SET hit_count = hit_count + 1, last_hit_at = now() WHERE cache_key = $1`,
      [cacheKey]
    );
    await incrementUsage(db, today, { cacheHits: 1 });
    return { payload: JSON.parse(freshRes.rows[0].payload_json), cached: true, stale: false };
  }

  // 2. Service key & daily quota check
  const serviceKey = (env.TOUR_API_SERVICE_KEY || "").trim();
  if (!serviceKey) {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(
        503,
        "TOUR_API_KEY_NOT_CONFIGURED",
        "Cloudflare Worker 시크릿에 TOUR_API_SERVICE_KEY가 설정되어 있지 않습니다."
      )
    );
  }

  const softLimit = Number.parseInt(env.TOUR_API_SOFT_LIMIT || "900", 10);
  const usageRes = await db.query(
    `SELECT upstream_calls FROM public.api_usage_daily WHERE usage_date = $1`,
    [today]
  );
  const currentCalls = usageRes.rows[0]?.upstream_calls || 0;
  if (currentCalls >= softLimit) {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(
        503,
        "TOUR_API_QUOTA_GUARD",
        "일일 TourAPI 안전 호출 예산에 도달해 신규 외부 요청을 일시 중단했습니다.",
        { upstreamCalls: currentCalls, softLimit }
      )
    );
  }

  // 3. Call upstream KorService2
  const baseUrl = (env.TOUR_API_BASE_URL || "https://apis.data.go.kr/B551011/KorService2").replace(/\/+$/, "");
  const isEncoded = String(env.TOUR_API_KEY_ENCODED || "false").toLowerCase() === "true";
  const search = new URLSearchParams(params);
  const encodedKey = isEncoded ? serviceKey : encodeURIComponent(serviceKey);
  const url = `${baseUrl}/${operation}?serviceKey=${encodedKey}&${search.toString()}`;

  const timeoutMs = Number.parseInt(env.TOUR_API_TIMEOUT_MS || "8000", 10);
  let resp;
  try {
    resp = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(
        504,
        "TOUR_API_UPSTREAM_ERROR",
        "한국관광공사 TourAPI 호출 시간 초과 또는 네트워크 오류입니다.",
        { reason: maskServiceKey(err?.message || "fetch failed") }
      ),
      true
    );
  }

  const rawText = await resp.text();
  if (!resp.ok) {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(502, "TOUR_API_HTTP_ERROR", `TourAPI 비정상 상태 코드(${resp.status})`),
      true
    );
  }

  if (rawText.includes("SERVICE_KEY_IS_NOT_REGISTERED_ERROR")) {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(
        502,
        "TOUR_API_INVALID_KEY",
        "TourAPI 인증키가 등록되지 않았거나 인코딩 설정이 맞지 않습니다 (SERVICE_KEY_IS_NOT_REGISTERED_ERROR)."
      ),
      true
    );
  }

  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(502, "TOUR_API_NON_JSON", "TourAPI가 JSON이 아닌 응답을 반환했습니다."),
      true
    );
  }

  const header = payload?.response?.header || {};
  const resultCode = String(header.resultCode || "");
  if (resultCode && resultCode !== "0000") {
    return returnStaleOrThrow(
      db,
      cacheKey,
      new AppError(502, "TOUR_API_RESULT_ERROR", `TourAPI 오류(${resultCode}): ${header.resultMsg || ""}`),
      true
    );
  }

  // 4. Persist cache + increment daily usage
  const ttl = OPERATION_TTL_SECONDS[operation] || 6 * 3600;
  const payloadText = JSON.stringify(payload);

  await db.query(
    `INSERT INTO public.tour_api_cache
       (cache_key, operation, query_params_json, payload_json, status_code, fetched_at, expires_at, hit_count, last_hit_at)
     VALUES ($1, $2, $3, $4, $5, now(), now() + ($6 * interval '1 second'), 0, null)
     ON CONFLICT (cache_key) DO UPDATE SET
       payload_json = EXCLUDED.payload_json,
       query_params_json = EXCLUDED.query_params_json,
       status_code = EXCLUDED.status_code,
       fetched_at = now(),
       expires_at = EXCLUDED.expires_at`,
    [cacheKey, operation, queryJson, payloadText, resp.status, ttl]
  );
  await incrementUsage(db, today, { upstream: 1 });

  return { payload, cached: false, stale: false };
}
