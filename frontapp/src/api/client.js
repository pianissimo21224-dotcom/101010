const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (window.location.port === "5173" ? "http://127.0.0.1:8000" : "");

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data?.error?.code || `HTTP_${res.status}`;
    const msg = data?.error?.message || `요청 처리 중 오류가 발생했습니다 (${res.status})`;
    const err = new Error(msg);
    err.code = code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getHealth: () => request("/api/v1/health"),
  getMeta: () => request("/api/v1/meta/content-types"),

  saveDevServiceKey: (serviceKey) =>
    request("/api/v1/dev/service-key", {
      method: "POST",
      body: JSON.stringify({ serviceKey }),
    }),

  getRegions: (regnCd = "") => {
    const qs = regnCd ? `?regnCd=${encodeURIComponent(regnCd)}` : "";
    return request(`/api/v1/regions${qs}`);
  },

  getPlaces: ({ q = "", regnCd = "", signguCd = "", contentTypeId = "", sort = "title", page = 1, size = 12 } = {}) => {
    const params = new URLSearchParams({
      sort,
      page: String(page),
      size: String(size),
    });
    if (q.trim()) params.set("q", q.trim());
    if (regnCd) params.set("regnCd", regnCd);
    if (regnCd && signguCd) params.set("signguCd", signguCd);
    if (contentTypeId) params.set("contentTypeId", contentTypeId);
    return request(`/api/v1/places?${params.toString()}`);
  },

  getPlaceDetail: (contentId, contentTypeId = "") => {
    const params = new URLSearchParams({ includeRecentPosts: "true" });
    if (contentTypeId) params.set("contentTypeId", contentTypeId);
    return request(`/api/v1/places/${encodeURIComponent(contentId)}?${params.toString()}`);
  },

  getPosts: ({ category = "", contentId = "", q = "", sort = "latest", page = 1, size = 15 } = {}) => {
    const params = new URLSearchParams({
      sort,
      page: String(page),
      size: String(size),
    });
    if (category) params.set("category", category);
    if (contentId) params.set("contentId", contentId);
    if (q.trim()) params.set("q", q.trim());
    return request(`/api/v1/posts?${params.toString()}`);
  },

  createPost: (payload) =>
    request("/api/v1/posts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPostDetail: (postId) => request(`/api/v1/posts/${postId}`),

  updatePost: (postId, payload) =>
    request(`/api/v1/posts/${postId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deletePost: (postId, password) =>
    request(`/api/v1/posts/${postId}`, {
      method: "DELETE",
      body: JSON.stringify({ password }),
    }),

  createComment: (postId, payload) =>
    request(`/api/v1/posts/${postId}/comments`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateComment: (commentId, payload) =>
    request(`/api/v1/comments/${commentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteComment: (commentId, password) =>
    request(`/api/v1/comments/${commentId}`, {
      method: "DELETE",
      body: JSON.stringify({ password }),
    }),

  reportPost: (postId, payload) =>
    request(`/api/v1/posts/${postId}/reports`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  reportComment: (commentId, payload) =>
    request(`/api/v1/comments/${commentId}/reports`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export function formatKst(isoString) {
  if (!isoString) return "-";
  try {
    const dt = new Date(isoString);
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt);
  } catch {
    return isoString;
  }
}

export const CATEGORY_LABELS = {
  free: "자유",
  review: "방문 후기",
  qna: "질문",
};
