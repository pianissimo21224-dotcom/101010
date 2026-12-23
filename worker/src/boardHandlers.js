import { cleanHtmlText, extractItems } from "./normalizer.js";
import { cleanText, hashPassword, verifyPassword } from "./security.js";
import { AppError, getCachedPayloadOnly } from "./tourClient.js";

const VALID_CATEGORIES = new Set(["free", "review", "qna"]);
const VALID_REASONS = new Set(["spam", "abuse", "privacy", "misleading", "other"]);

const BLINDED_POST_MSG = "신고가 누적되어 숨김 처리된 게시글입니다.";
const DELETED_COMMENT_MSG = "삭제된 댓글입니다.";
const BLINDED_COMMENT_MSG = "신고가 누적되어 숨김 처리된 댓글입니다.";

function formatPlaceRef(row) {
  if (!row.content_id) return null;
  return {
    contentId: row.content_id,
    contentTypeId: row.content_type_id || null,
    placeTitle: row.place_title || null,
    placeAddr: row.place_addr || null,
  };
}

function toPostListItem(row) {
  return {
    id: Number(row.id),
    category: row.category,
    nickname: row.nickname,
    title: row.title,
    place: formatPlaceRef(row),
    viewCount: row.view_count,
    commentCount: row.comment_count,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toCommentOut(row) {
  let body = row.body;
  let nickname = row.nickname;
  if (row.status === "deleted") {
    body = DELETED_COMMENT_MSG;
    nickname = "익명";
  } else if (row.status === "blinded") {
    body = BLINDED_COMMENT_MSG;
    nickname = "익명";
  }
  return {
    id: Number(row.id),
    postId: Number(row.post_id),
    nickname,
    body,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getPostCountsByContentIds(db, contentIds) {
  const cleaned = [...new Set(contentIds.filter(Boolean))];
  if (!cleaned.length) return {};
  const res = await db.query(
    `SELECT content_id, COUNT(*)::int AS cnt
     FROM public.posts
     WHERE status = 'active' AND content_id = ANY($1::text[])
     GROUP BY content_id`,
    [cleaned]
  );
  const out = {};
  for (const row of res.rows) {
    out[row.content_id] = row.cnt;
  }
  return out;
}

export async function getRecentPostsForPlace(db, contentId, limit = 5) {
  const cntRes = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM public.posts WHERE status = 'active' AND content_id = $1`,
    [contentId]
  );
  const total = cntRes.rows[0]?.cnt || 0;
  if (!total) return { postCount: 0, recentPosts: [] };

  const rowsRes = await db.query(
    `SELECT id, category, nickname, title, comment_count, created_at
     FROM public.posts
     WHERE status = 'active' AND content_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [contentId, limit]
  );
  return {
    postCount: total,
    recentPosts: rowsRes.rows.map((r) => ({
      id: Number(r.id),
      category: r.category,
      nickname: r.nickname,
      title: r.title,
      commentCount: r.comment_count,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

export async function listPosts(db, url) {
  const category = url.searchParams.get("category") || "";
  const contentId = (url.searchParams.get("contentId") || "").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const sort = url.searchParams.get("sort") || "latest";
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const size = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("size") || "15", 10) || 15));

  if (category && !VALID_CATEGORIES.has(category)) {
    throw new AppError(422, "VALIDATION_ERROR", "올바르지 않은 카테고리입니다.");
  }

  const conditions = [`status = 'active'`];
  const values = [];

  if (category) {
    values.push(category);
    conditions.push(`category = $${values.length}`);
  }
  if (contentId) {
    values.push(contentId);
    conditions.push(`content_id = $${values.length}`);
  }
  if (q) {
    values.push(`%${q}%`);
    const idx = values.length;
    conditions.push(`(title ILIKE $${idx} OR body ILIKE $${idx} OR coalesce(place_title, '') ILIKE $${idx})`);
  }

  const whereSql = conditions.join(" AND ");
  const countRes = await db.query(`SELECT COUNT(*)::int AS cnt FROM public.posts WHERE ${whereSql}`, values);
  const totalCount = countRes.rows[0]?.cnt || 0;
  const totalPages = totalCount > 0 ? Math.ceil(totalCount / size) : 0;

  let orderSql = "created_at DESC, id DESC";
  if (sort === "views") orderSql = "view_count DESC, id DESC";
  else if (sort === "comments") orderSql = "comment_count DESC, id DESC";

  const offset = (page - 1) * size;
  const listValues = [...values, size, offset];
  const rowsRes = await db.query(
    `SELECT id, category, content_id, content_type_id, place_title, place_addr,
            nickname, title, view_count, comment_count, created_at, updated_at
     FROM public.posts
     WHERE ${whereSql}
     ORDER BY ${orderSql}
     LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
    listValues
  );

  return {
    items: rowsRes.rows.map(toPostListItem),
    pagination: { page, size, totalCount, totalPages },
  };
}

export async function createPost(db, env, bodyJson, ipHash) {
  const category = bodyJson.category || "free";
  if (!VALID_CATEGORIES.has(category)) {
    throw new AppError(422, "VALIDATION_ERROR", "올바르지 않은 카테고리입니다.");
  }

  const nickname = cleanText(bodyJson.nickname).slice(0, 20) || "익명";
  const password = String(bodyJson.password || "");
  if (password.length < 4 || password.length > 32) {
    throw new AppError(422, "VALIDATION_ERROR", "비밀번호는 4~32자여야 합니다.");
  }

  const title = cleanText(bodyJson.title);
  if (title.length < 2 || title.length > 100) {
    throw new AppError(422, "VALIDATION_ERROR", "제목은 2~100자여야 합니다.");
  }

  const body = cleanText(bodyJson.body);
  if (body.length < 5 || body.length > 5000) {
    throw new AppError(422, "VALIDATION_ERROR", "본문은 5~5000자여야 합니다.");
  }

  let contentId = bodyJson.contentId ? String(bodyJson.contentId).trim() : null;
  if (contentId && !/^\d+$/.test(contentId)) {
    throw new AppError(422, "VALIDATION_ERROR", "contentId는 숫자 형식이어야 합니다.");
  }

  let contentTypeId = cleanText(bodyJson.contentTypeId).slice(0, 8) || null;
  let placeTitle = cleanText(bodyJson.placeTitle).slice(0, 120) || null;
  let placeAddr = cleanText(bodyJson.placeAddr).slice(0, 255) || null;

  if (contentId) {
    const cachedCommon = await getCachedPayloadOnly(db, env, "detailCommon2", {
      contentId,
      numOfRows: "1",
      pageNo: "1",
    });
    const items = extractItems(cachedCommon);
    if (items.length) {
      const first = items[0];
      placeTitle = cleanHtmlText(first.title) || placeTitle;
      const addr1 = cleanHtmlText(first.addr1);
      const addr2 = cleanHtmlText(first.addr2);
      placeAddr = (addr2 ? `${addr1} ${addr2}`.trim() : addr1) || placeAddr;
      contentTypeId = String(first.contenttypeid ?? "").trim() || contentTypeId;
    }
  }

  const pwHash = await hashPassword(password);
  const res = await db.query(
    `INSERT INTO public.posts
       (category, content_id, content_type_id, place_title, place_addr, nickname, password_hash, title, body, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, category, content_id, content_type_id, place_title, place_addr,
               nickname, title, view_count, comment_count, created_at, updated_at`,
    [category, contentId, contentTypeId, placeTitle, placeAddr, nickname, pwHash, title, body, ipHash]
  );

  return toPostListItem(res.rows[0]);
}

export async function getPostDetail(db, postId) {
  const postRes = await db.query(`SELECT * FROM public.posts WHERE id = $1`, [postId]);
  const post = postRes.rows[0];
  if (!post || post.status === "deleted") {
    throw new AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.");
  }

  let viewCount = post.view_count;
  if (post.status === "active") {
    const upd = await db.query(
      `UPDATE public.posts SET view_count = view_count + 1 WHERE id = $1 RETURNING view_count`,
      [postId]
    );
    viewCount = upd.rows[0]?.view_count ?? viewCount + 1;
  }

  const commentsRes = await db.query(
    `SELECT * FROM public.comments WHERE post_id = $1 ORDER BY created_at ASC, id ASC`,
    [postId]
  );

  const isBlinded = post.status === "blinded";
  return {
    id: Number(post.id),
    category: post.category,
    nickname: isBlinded ? "익명" : post.nickname,
    title: isBlinded ? BLINDED_POST_MSG : post.title,
    body: isBlinded ? BLINDED_POST_MSG : post.body,
    status: post.status,
    isBlinded,
    place: formatPlaceRef(post),
    viewCount,
    commentCount: post.comment_count,
    createdAt: new Date(post.created_at).toISOString(),
    updatedAt: new Date(post.updated_at).toISOString(),
    comments: commentsRes.rows.map(toCommentOut),
  };
}

export async function updatePost(db, postId, bodyJson) {
  const postRes = await db.query(`SELECT * FROM public.posts WHERE id = $1`, [postId]);
  const post = postRes.rows[0];
  if (!post || post.status === "deleted") {
    throw new AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.");
  }
  if (post.status === "blinded") {
    throw new AppError(409, "POST_BLINDED", "블라인드 처리된 게시글은 수정할 수 없습니다.");
  }

  const ok = await verifyPassword(String(bodyJson.password || ""), post.password_hash);
  if (!ok) {
    throw new AppError(403, "INVALID_PASSWORD", "비밀번호가 일치하지 않습니다.");
  }

  const nextCategory = bodyJson.category ?? post.category;
  if (!VALID_CATEGORIES.has(nextCategory)) {
    throw new AppError(422, "VALIDATION_ERROR", "올바르지 않은 카테고리입니다.");
  }
  const nextTitle = bodyJson.title !== undefined ? cleanText(bodyJson.title) : post.title;
  const nextBody = bodyJson.body !== undefined ? cleanText(bodyJson.body) : post.body;

  if (nextTitle.length < 2 || nextTitle.length > 100 || nextBody.length < 5 || nextBody.length > 5000) {
    throw new AppError(422, "VALIDATION_ERROR", "제목(2~100자) 및 본문(5~5000자) 길이를 확인하세요.");
  }

  const upd = await db.query(
    `UPDATE public.posts
     SET category = $1, title = $2, body = $3, updated_at = now()
     WHERE id = $4
     RETURNING id, category, content_id, content_type_id, place_title, place_addr,
               nickname, title, view_count, comment_count, created_at, updated_at`,
    [nextCategory, nextTitle, nextBody, postId]
  );
  return toPostListItem(upd.rows[0]);
}

export async function deletePost(db, postId, bodyJson) {
  const postRes = await db.query(`SELECT id, status, password_hash FROM public.posts WHERE id = $1`, [postId]);
  const post = postRes.rows[0];
  if (!post || post.status === "deleted") {
    throw new AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.");
  }
  const ok = await verifyPassword(String(bodyJson.password || ""), post.password_hash);
  if (!ok) {
    throw new AppError(403, "INVALID_PASSWORD", "비밀번호가 일치하지 않습니다.");
  }
  await db.query(
    `UPDATE public.posts SET status = 'deleted', deleted_at = now(), updated_at = now() WHERE id = $1`,
    [postId]
  );
  return { deleted: true };
}

export async function createComment(db, postId, bodyJson, ipHash) {
  const postRes = await db.query(`SELECT id, status FROM public.posts WHERE id = $1`, [postId]);
  const post = postRes.rows[0];
  if (!post || post.status === "deleted") {
    throw new AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.");
  }
  if (post.status === "blinded") {
    throw new AppError(409, "POST_BLINDED", "블라인드 처리된 게시글에는 댓글을 작성할 수 없습니다.");
  }

  const nickname = cleanText(bodyJson.nickname).slice(0, 20) || "익명";
  const password = String(bodyJson.password || "");
  const body = cleanText(bodyJson.body);
  if (password.length < 4 || password.length > 32) {
    throw new AppError(422, "VALIDATION_ERROR", "비밀번호는 4~32자여야 합니다.");
  }
  if (body.length < 1 || body.length > 1000) {
    throw new AppError(422, "VALIDATION_ERROR", "댓글 내용은 1~1000자여야 합니다.");
  }

  const pwHash = await hashPassword(password);
  const res = await db.query(
    `INSERT INTO public.comments (post_id, nickname, password_hash, body, ip_hash)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [postId, nickname, pwHash, body, ipHash]
  );
  await db.query(`UPDATE public.posts SET comment_count = comment_count + 1 WHERE id = $1`, [postId]);
  return toCommentOut(res.rows[0]);
}

export async function updateComment(db, commentId, bodyJson) {
  const cRes = await db.query(`SELECT * FROM public.comments WHERE id = $1`, [commentId]);
  const comment = cRes.rows[0];
  if (!comment || comment.status === "deleted") {
    throw new AppError(404, "COMMENT_NOT_FOUND", "댓글을 찾을 수 없습니다.");
  }
  if (comment.status === "blinded") {
    throw new AppError(409, "COMMENT_BLINDED", "블라인드 처리된 댓글은 수정할 수 없습니다.");
  }
  const ok = await verifyPassword(String(bodyJson.password || ""), comment.password_hash);
  if (!ok) {
    throw new AppError(403, "INVALID_PASSWORD", "비밀번호가 일치하지 않습니다.");
  }
  const body = cleanText(bodyJson.body);
  if (body.length < 1 || body.length > 1000) {
    throw new AppError(422, "VALIDATION_ERROR", "댓글 내용은 1~1000자여야 합니다.");
  }
  const upd = await db.query(
    `UPDATE public.comments SET body = $1, updated_at = now() WHERE id = $2 RETURNING *`,
    [body, commentId]
  );
  return toCommentOut(upd.rows[0]);
}

export async function deleteComment(db, commentId, bodyJson) {
  const cRes = await db.query(`SELECT * FROM public.comments WHERE id = $1`, [commentId]);
  const comment = cRes.rows[0];
  if (!comment || comment.status === "deleted") {
    throw new AppError(404, "COMMENT_NOT_FOUND", "댓글을 찾을 수 없습니다.");
  }
  const ok = await verifyPassword(String(bodyJson.password || ""), comment.password_hash);
  if (!ok) {
    throw new AppError(403, "INVALID_PASSWORD", "비밀번호가 일치하지 않습니다.");
  }
  await db.query(
    `UPDATE public.comments SET status = 'deleted', deleted_at = now(), updated_at = now() WHERE id = $1`,
    [commentId]
  );
  if (comment.status === "active") {
    await db.query(
      `UPDATE public.posts SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = $1`,
      [comment.post_id]
    );
  }
  return { deleted: true };
}

export async function reportTarget(db, env, targetType, targetId, bodyJson, ipHash) {
  const reason = String(bodyJson.reason || "");
  if (!VALID_REASONS.has(reason)) {
    throw new AppError(422, "VALIDATION_ERROR", "올바르지 않은 신고 사유입니다.");
  }
  const detail = cleanText(bodyJson.detail).slice(0, 300) || null;
  const threshold = Number.parseInt(env.REPORT_BLIND_THRESHOLD || "5", 10);

  const table = targetType === "post" ? "public.posts" : "public.comments";
  const tRes = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [targetId]);
  const target = tRes.rows[0];
  if (!target || target.status === "deleted") {
    throw new AppError(404, targetType === "post" ? "POST_NOT_FOUND" : "COMMENT_NOT_FOUND", "신고 대상을 찾을 수 없습니다.");
  }

  try {
    await db.query(
      `INSERT INTO public.reports (target_type, target_id, reason, detail, reporter_ip_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [targetType, targetId, reason, detail, ipHash]
    );
  } catch (err) {
    if (err?.code === "23505") {
      throw new AppError(409, "ALREADY_REPORTED", "이미 신고한 대상입니다.");
    }
    throw err;
  }

  const upd = await db.query(
    `UPDATE public.posts SET report_count = report_count + 1 WHERE id = $1 RETURNING report_count, status`
      .replace("public.posts", table),
    [targetId]
  );
  const updated = upd.rows[0];
  let blinded = updated.status === "blinded";

  if (updated.report_count >= threshold && updated.status === "active") {
    await db.query(`UPDATE ${table} SET status = 'blinded', updated_at = now() WHERE id = $1`, [targetId]);
    blinded = true;
    if (targetType === "comment") {
      await db.query(
        `UPDATE public.posts SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = $1`,
        [target.post_id]
      );
    }
  }

  return { reported: true, blinded };
}
