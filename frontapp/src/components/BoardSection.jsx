import React, { useEffect, useState } from "react";
import { api, CATEGORY_LABELS, formatKst } from "../api/client";

export default function BoardSection({
  prefillPlace,
  onClearPrefillPlace,
  onOpenPlace,
  onOpenPost,
  refreshToken,
  onToast,
}) {
  const [category, setCategory] = useState("");
  const [contentIdFilter, setContentIdFilter] = useState("");
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [sort, setSort] = useState("latest");
  const [page, setPage] = useState(1);

  const [posts, setPosts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, size: 15, totalCount: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Write form state
  const [formCategory, setFormCategory] = useState("review");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [linkedPlace, setLinkedPlace] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (prefillPlace) {
      setLinkedPlace({
        contentId: prefillPlace.contentId,
        contentTypeId: prefillPlace.contentTypeId || "",
        placeTitle: prefillPlace.title || prefillPlace.placeTitle || "",
        placeAddr: prefillPlace.address || prefillPlace.placeAddr || "",
      });
      setFormCategory("review");
    }
  }, [prefillPlace]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api
      .getPosts({
        category,
        contentId: contentIdFilter,
        q: submittedQuery,
        sort,
        page,
        size: 15,
      })
      .then((res) => {
        if (!active) return;
        setPosts(res.items || []);
        setPagination(res.pagination || { page: 1, size: 15, totalCount: 0, totalPages: 0 });
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, contentIdFilter, submittedQuery, sort, page, refreshToken]);

  async function handleCreatePost(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createPost({
        category: formCategory,
        nickname: nickname.trim() || null,
        password,
        title,
        body,
        contentId: linkedPlace?.contentId || null,
        contentTypeId: linkedPlace?.contentTypeId || null,
        placeTitle: linkedPlace?.placeTitle || null,
        placeAddr: linkedPlace?.placeAddr || null,
      });
      setNickname("");
      setPassword("");
      setTitle("");
      setBody("");
      setLinkedPlace(null);
      if (onClearPrefillPlace) onClearPrefillPlace();
      onToast("익명 게시글이 Supabase DB에 저장되었습니다.");
      setPage(1);
      const refreshed = await api.getPosts({ category, contentId: contentIdFilter, q: submittedQuery, sort, page: 1, size: 15 });
      setPosts(refreshed.items || []);
      setPagination(refreshed.pagination);
    } catch (err) {
      onToast(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="board-layout">
      <div className="stack-md">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>익명 여행 게시판</h2>
              <p className="muted">
                로그인 없이 닉네임과 비밀번호(Argon2id 해시)만으로 자유롭게 후기·질문을 남길 수 있습니다.
              </p>
            </div>
            <span className="pill pill-live">총 {pagination.totalCount}건</span>
          </div>

          <div className="chip-row" style={{ marginTop: 12 }}>
            {[
              { id: "", label: "전체" },
              { id: "review", label: "방문 후기" },
              { id: "free", label: "자유" },
              { id: "qna", label: "질문" },
            ].map((c) => (
              <button
                key={c.id || "all"}
                type="button"
                className={`chip ${category === c.id ? "is-active" : ""}`}
                onClick={() => {
                  setCategory(c.id);
                  setPage(1);
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <form
            className="board-filter-row"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSubmittedQuery(query.trim());
            }}
          >
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="제목·본문·관광지명 검색"
            />
            <input
              type="text"
              value={contentIdFilter}
              onChange={(e) => {
                setContentIdFilter(e.target.value.trim());
                setPage(1);
              }}
              placeholder="contentId 필터 (선택)"
              style={{ maxWidth: 180 }}
            />
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              style={{ maxWidth: 130 }}
            >
              <option value="latest">최신순</option>
              <option value="views">조회순</option>
              <option value="comments">댓글순</option>
            </select>
            <button type="submit" className="btn btn-ghost">
              검색
            </button>
          </form>
        </div>

        {error && <div className="banner banner-error">{error}</div>}

        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>분류</th>
                <th>제목</th>
                <th>연결 관광지</th>
                <th>닉네임</th>
                <th>댓글</th>
                <th>조회</th>
                <th>작성일</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="muted" style={{ textAlign: "center", padding: 28 }}>
                    게시글을 불러오는 중입니다...
                  </td>
                </tr>
              ) : posts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted" style={{ textAlign: "center", padding: 28 }}>
                    등록된 게시글이 없습니다. 오른쪽 폼에서 첫 글을 작성해 보세요!
                  </td>
                </tr>
              ) : (
                posts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <span className="pill pill-subtle">
                        {CATEGORY_LABELS[p.category] || p.category}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onOpenPost(p.id)}
                      >
                        {p.title}
                      </button>
                    </td>
                    <td>
                      {p.place ? (
                        <button
                          type="button"
                          className="place-tag-btn"
                          onClick={() =>
                            onOpenPlace({
                              contentId: p.place.contentId,
                              contentTypeId: p.place.contentTypeId,
                              title: p.place.placeTitle,
                            })
                          }
                        >
                          📍 {p.place.placeTitle || `#${p.place.contentId}`}
                        </button>
                      ) : (
                        <span className="muted">-</span>
                      )}
                    </td>
                    <td>{p.nickname}</td>
                    <td>{p.commentCount}</td>
                    <td>{p.viewCount}</td>
                    <td className="muted">{formatKst(p.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="pager">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← 이전
            </button>
            <span className="muted">
              {pagination.page} / {pagination.totalPages} 페이지
            </span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            >
              다음 →
            </button>
          </div>
        )}
      </div>

      <aside className="panel compose-card">
        <h3>익명 글쓰기</h3>
        <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>
          비밀번호는 수정·삭제 시에만 사용되며 암호화(Argon2id)되어 저장됩니다.
        </p>

        {linkedPlace && (
          <div className="linked-place-banner">
            <div>
              <strong>📍 {linkedPlace.placeTitle || linkedPlace.contentId}</strong>
              <span className="muted"> ({linkedPlace.contentId})</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setLinkedPlace(null);
                if (onClearPrefillPlace) onClearPrefillPlace();
              }}
            >
              연결 해제
            </button>
          </div>
        )}

        <form className="stack-sm" style={{ marginTop: 12 }} onSubmit={handleCreatePost}>
          <div className="form-2col">
            <label className="field">
              <span className="field-label">카테고리</span>
              <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)}>
                <option value="review">방문 후기</option>
                <option value="free">자유</option>
                <option value="qna">질문</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">닉네임 (선택)</span>
              <input
                type="text"
                maxLength={20}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="비우면 '익명'"
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">
              수정·삭제 비밀번호 <em className="req">필수</em>
            </span>
            <input
              type="password"
              required
              minLength={4}
              maxLength={32}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="4~32자 입력"
            />
          </label>

          <label className="field">
            <span className="field-label">
              제목 <em className="req">필수</em>
            </span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력하세요 (2~100자)"
            />
          </label>

          <label className="field">
            <span className="field-label">
              본문 <em className="req">필수</em>
            </span>
            <textarea
              required
              minLength={5}
              maxLength={5000}
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="방문 팁, 여행 후기, 질문을 자유롭게 남겨 주세요 (5자 이상)"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "저장 중..." : "익명 게시글 등록"}
          </button>
        </form>
      </aside>
    </section>
  );
}
