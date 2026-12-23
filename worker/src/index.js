import { Client } from "pg";
import * as board from "./boardHandlers.js";
import {
  BOARD_CATEGORIES,
  CONTENT_TYPE_MAP,
  REPORT_REASONS,
  extractItems,
  normalizePlaceDetail,
  normalizePlaceList,
  normalizeRegions,
} from "./normalizer.js";
import { extractClientIp, hashIp } from "./security.js";
import { AppError, callTourOperation, getTodayUsage } from "./tourClient.js";

const SORT_TO_ARRANGE = {
  title: "A",
  modified: "C",
  created: "D",
  title_img: "O",
  modified_img: "Q",
  created_img: "R",
};

function resolveCorsOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const allowed = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.includes(origin)) return origin;
  // Allow Cloudflare Pages preview subdomains for this project
  if (/^https:\/\/([a-z0-9-]+\.)?tour-board-frontapp\.pages\.dev$/i.test(origin)) {
    return origin;
  }
  return null;
}

function jsonResponse(payload, status = 200, corsOrigin = null, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  if (corsOrigin) {
    headers.set("Access-Control-Allow-Origin", corsOrigin);
    headers.set("Vary", "Origin");
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "요청 본문이 올바른 JSON 형식이 아닙니다.");
  }
}

async function safeOptionalTour(db, env, op, params) {
  try {
    const res = await callTourOperation(db, env, op, params);
    return { ...res, warning: null };
  } catch (err) {
    return {
      payload: null,
      cached: false,
      stale: false,
      warning: `${op}: ${err?.code || "ERROR"}`,
    };
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();
    const corsOrigin = resolveCorsOrigin(request, env);

    if (method === "OPTIONS") {
      const headers = new Headers({
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400",
      });
      if (corsOrigin) {
        headers.set("Access-Control-Allow-Origin", corsOrigin);
        headers.set("Vary", "Origin");
      }
      return new Response(null, { status: 204, headers });
    }

    if (path === "/" || path === "/api/v1") {
      return jsonResponse(
        {
          service: "tour-board-worker",
          runtime: "cloudflare-workers",
          database: "supabase-postgresql-hyperdrive",
          health: "/api/v1/health",
        },
        200,
        corsOrigin
      );
    }

    if (path === "/api/v1/meta/content-types" && method === "GET") {
      return jsonResponse(
        {
          contentTypes: Object.entries(CONTENT_TYPE_MAP).map(([id, name]) => ({ id, name })),
          boardCategories: BOARD_CATEGORIES,
          reportReasons: REPORT_REASONS,
        },
        200,
        corsOrigin
      );
    }

    if (!env.HYPERDRIVE?.connectionString) {
      return jsonResponse(
        { error: { code: "HYPERDRIVE_NOT_CONFIGURED", message: "Hyperdrive 바인딩이 설정되지 않았습니다.", details: null } },
        500,
        corsOrigin
      );
    }

    const db = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    try {
      await db.connect();

      // 1. Health
      if (path === "/api/v1/health" && method === "GET") {
        await db.query("SELECT 1");
        const usage = await getTodayUsage(db, env);
        return jsonResponse(
          {
            status: "ok",
            database: "connected",
            databaseEngine: "supabase-postgresql",
            supabaseUrl: env.SUPABASE_URL || null,
            tourApi: usage,
          },
          200,
          corsOrigin
        );
      }

      // 2. Regions (ldongCode2)
      if (path === "/api/v1/regions" && method === "GET") {
        const regnCd = (url.searchParams.get("regnCd") || "").trim();
        const extra = { numOfRows: 100, pageNo: 1, lDongListYn: "N" };
        if (regnCd) extra.lDongRegnCd = regnCd;
        const { payload, cached, stale } = await callTourOperation(db, env, "ldongCode2", extra);
        return jsonResponse(
          { items: normalizeRegions(payload), meta: { cached, stale } },
          200,
          corsOrigin
        );
      }

      // 3. Places list/search
      if (path === "/api/v1/places" && method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        const regnCd = (url.searchParams.get("regnCd") || "").trim();
        const signguCd = (url.searchParams.get("signguCd") || "").trim();
        const contentTypeId = (url.searchParams.get("contentTypeId") || "").trim();
        const sort = url.searchParams.get("sort") || "title";
        const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
        const size = Math.min(40, Math.max(1, Number.parseInt(url.searchParams.get("size") || "12", 10) || 12));

        if (signguCd && !regnCd) {
          throw new AppError(422, "MISSING_PARENT_REGION", "signguCd를 지정할 때는 regnCd가 필요합니다.");
        }
        if (contentTypeId && !CONTENT_TYPE_MAP[contentTypeId]) {
          throw new AppError(422, "INVALID_CONTENT_TYPE_ID", "지원하지 않는 contentTypeId입니다.");
        }
        if (!SORT_TO_ARRANGE[sort]) {
          throw new AppError(422, "INVALID_SORT", "지원하지 않는 정렬 옵션입니다.");
        }

        const operation = q ? "searchKeyword2" : "areaBasedList2";
        const extra = {
          numOfRows: size,
          pageNo: page,
          arrange: SORT_TO_ARRANGE[sort],
        };
        if (q) extra.keyword = q;
        if (regnCd) extra.lDongRegnCd = regnCd;
        if (signguCd) extra.lDongSignguCd = signguCd;
        if (contentTypeId) extra.contentTypeId = contentTypeId;

        const { payload, cached, stale } = await callTourOperation(db, env, operation, extra);
        const rawItems = extractItems(payload);
        const contentIds = rawItems.map((r) => String(r.contentid ?? "").trim()).filter(Boolean);
        const postCounts = await board.getPostCountsByContentIds(db, contentIds);
        const { items, totalCount } = normalizePlaceList(payload, postCounts);
        const totalPages = totalCount > 0 ? Math.ceil(totalCount / size) : 0;

        return jsonResponse(
          {
            items,
            pagination: { page, size, totalCount, totalPages },
            meta: { sourceOperation: operation, cached, stale },
          },
          200,
          corsOrigin
        );
      }

      // 4. Place detail
      const placeMatch = path.match(/^\/api\/v1\/places\/([^/]+)$/);
      if (placeMatch && method === "GET") {
        const cid = decodeURIComponent(placeMatch[1]).trim();
        if (!/^\d+$/.test(cid)) {
          throw new AppError(422, "INVALID_CONTENT_ID", "contentId는 숫자 형식이어야 합니다.");
        }
        const contentTypeId = (url.searchParams.get("contentTypeId") || "").trim();
        const includeRecent = url.searchParams.get("includeRecentPosts") !== "false";

        const commonParams = { contentId: cid, numOfRows: 1, pageNo: 1 };
        const imageParams = { contentId: cid, imageYN: "Y", numOfRows: 20, pageNo: 1 };

        let commonRes;
        let introRes;
        let infoRes;
        let imageRes;

        if (contentTypeId) {
          const typedParams = { contentId: cid, contentTypeId, numOfRows: 20, pageNo: 1 };
          [commonRes, introRes, infoRes, imageRes] = await Promise.all([
            callTourOperation(db, env, "detailCommon2", commonParams),
            safeOptionalTour(db, env, "detailIntro2", typedParams),
            safeOptionalTour(db, env, "detailInfo2", typedParams),
            safeOptionalTour(db, env, "detailImage2", imageParams),
          ]);
        } else {
          commonRes = await callTourOperation(db, env, "detailCommon2", commonParams);
          const commonItems = extractItems(commonRes.payload);
          if (!commonItems.length) {
            throw new AppError(404, "PLACE_NOT_FOUND", "해당 관광지 정보를 찾을 수 없습니다.");
          }
          const detectedType = String(commonItems[0].contenttypeid ?? "").trim();
          if (detectedType) {
            const typedParams = { contentId: cid, contentTypeId: detectedType, numOfRows: 20, pageNo: 1 };
            [introRes, infoRes, imageRes] = await Promise.all([
              safeOptionalTour(db, env, "detailIntro2", typedParams),
              safeOptionalTour(db, env, "detailInfo2", typedParams),
              safeOptionalTour(db, env, "detailImage2", imageParams),
            ]);
          } else {
            introRes = { payload: null, cached: false, stale: false, warning: "detailIntro2: NO_TYPE" };
            infoRes = { payload: null, cached: false, stale: false, warning: "detailInfo2: NO_TYPE" };
            imageRes = await safeOptionalTour(db, env, "detailImage2", imageParams);
          }
        }

        const normalized = normalizePlaceDetail(
          commonRes.payload,
          introRes.payload,
          infoRes.payload,
          imageRes.payload
        );
        if (!normalized) {
          throw new AppError(404, "PLACE_NOT_FOUND", "해당 관광지 정보를 찾을 수 없습니다.");
        }

        const cachedParts = [];
        const staleParts = [];
        const partialWarnings = [];
        if (commonRes.cached) cachedParts.push("detailCommon2");
        if (commonRes.stale) staleParts.push("detailCommon2");

        for (const [opName, res] of [
          ["detailIntro2", introRes],
          ["detailInfo2", infoRes],
          ["detailImage2", imageRes],
        ]) {
          if (res.payload && res.cached) cachedParts.push(opName);
          if (res.payload && res.stale) staleParts.push(opName);
          if (res.warning) partialWarnings.push(res.warning);
        }

        let community;
        if (includeRecent) {
          community = await board.getRecentPostsForPlace(db, cid, 5);
        } else {
          const counts = await board.getPostCountsByContentIds(db, [cid]);
          community = { postCount: counts[cid] || 0, recentPosts: [] };
        }

        return jsonResponse(
          {
            ...normalized,
            community,
            meta: { cachedParts, staleParts, partialWarnings },
          },
          200,
          corsOrigin
        );
      }

      // 5. Anonymous Board Routes
      const ipHash = await hashIp(extractClientIp(request), env.IP_HASH_SECRET);

      if (path === "/api/v1/posts" && method === "GET") {
        return jsonResponse(await board.listPosts(db, url), 200, corsOrigin);
      }
      if (path === "/api/v1/posts" && method === "POST") {
        const body = await readJsonBody(request);
        return jsonResponse(await board.createPost(db, env, body, ipHash), 201, corsOrigin);
      }

      const postIdMatch = path.match(/^\/api\/v1\/posts\/(\d+)$/);
      if (postIdMatch) {
        const postId = Number.parseInt(postIdMatch[1], 10);
        if (method === "GET") return jsonResponse(await board.getPostDetail(db, postId), 200, corsOrigin);
        if (method === "PATCH") return jsonResponse(await board.updatePost(db, postId, await readJsonBody(request)), 200, corsOrigin);
        if (method === "DELETE") return jsonResponse(await board.deletePost(db, postId, await readJsonBody(request)), 200, corsOrigin);
      }

      const postCommentsMatch = path.match(/^\/api\/v1\/posts\/(\d+)\/comments$/);
      if (postCommentsMatch && method === "POST") {
        const postId = Number.parseInt(postCommentsMatch[1], 10);
        return jsonResponse(await board.createComment(db, postId, await readJsonBody(request), ipHash), 201, corsOrigin);
      }

      const commentIdMatch = path.match(/^\/api\/v1\/comments\/(\d+)$/);
      if (commentIdMatch) {
        const commentId = Number.parseInt(commentIdMatch[1], 10);
        if (method === "PATCH") return jsonResponse(await board.updateComment(db, commentId, await readJsonBody(request)), 200, corsOrigin);
        if (method === "DELETE") return jsonResponse(await board.deleteComment(db, commentId, await readJsonBody(request)), 200, corsOrigin);
      }

      const postReportMatch = path.match(/^\/api\/v1\/posts\/(\d+)\/reports$/);
      if (postReportMatch && method === "POST") {
        const postId = Number.parseInt(postReportMatch[1], 10);
        return jsonResponse(
          await board.reportTarget(db, env, "post", postId, await readJsonBody(request), ipHash),
          201,
          corsOrigin
        );
      }

      const commentReportMatch = path.match(/^\/api\/v1\/comments\/(\d+)\/reports$/);
      if (commentReportMatch && method === "POST") {
        const commentId = Number.parseInt(commentReportMatch[1], 10);
        return jsonResponse(
          await board.reportTarget(db, env, "comment", commentId, await readJsonBody(request), ipHash),
          201,
          corsOrigin
        );
      }

      return jsonResponse(
        { error: { code: "NOT_FOUND", message: "요청하신 경로를 찾을 수 없습니다.", details: null } },
        404,
        corsOrigin
      );
    } catch (err) {
      if (err instanceof AppError) {
        return jsonResponse(
          { error: { code: err.code, message: err.message, details: err.details } },
          err.statusCode,
          corsOrigin,
          err.headers
        );
      }
      console.error(JSON.stringify({ level: "error", path, method, message: err?.message || "unexpected" }));
      return jsonResponse(
        { error: { code: "INTERNAL_SERVER_ERROR", message: "서버 처리 중 오류가 발생했습니다.", details: null } },
        500,
        corsOrigin
      );
    } finally {
      ctx.waitUntil(db.end().catch(() => {}));
    }
  },
};
