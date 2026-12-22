import React, { useEffect, useState } from "react";
import { api } from "../api/client";

const CONTENT_TYPES = [
  { id: "", name: "전체" },
  { id: "12", name: "관광지" },
  { id: "14", name: "문화시설" },
  { id: "15", name: "축제·행사" },
  { id: "25", name: "여행코스" },
  { id: "28", name: "레포츠" },
  { id: "32", name: "숙박" },
  { id: "38", name: "쇼핑" },
  { id: "39", name: "음식점" },
];

export default function PlaceExplorer({ onSelectPlace, onWriteReviewForPlace, onHealthRefresh }) {
  const [provinces, setProvinces] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [regnCd, setRegnCd] = useState("11");
  const [signguCd, setSignguCd] = useState("");
  const [contentTypeId, setContentTypeId] = useState("12");
  const [keyword, setKeyword] = useState("");
  const [submittedKeyword, setSubmittedKeyword] = useState("");
  const [sort, setSort] = useState("title_img");
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState("cards");

  const [places, setPlaces] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, size: 12, totalCount: 0, totalPages: 0 });
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .getRegions("")
      .then((res) => {
        if (active) setProvinces(res.items || []);
      })
      .catch(() => {
        // Regions dropdown gracefully falls back if TourAPI key not configured
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSignguCd("");
    if (!regnCd) {
      setDistricts([]);
      return;
    }
    api
      .getRegions(regnCd)
      .then((res) => {
        if (active) setDistricts(res.items || []);
      })
      .catch(() => {
        if (active) setDistricts([]);
      });
    return () => {
      active = false;
    };
  }, [regnCd]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api
      .getPlaces({
        q: submittedKeyword,
        regnCd,
        signguCd,
        contentTypeId,
        sort,
        page,
        size: 12,
      })
      .then((res) => {
        if (!active) return;
        setPlaces(res.items || []);
        setPagination(res.pagination || { page: 1, size: 12, totalCount: 0, totalPages: 0 });
        setMeta(res.meta || null);
        if (onHealthRefresh) onHealthRefresh();
      })
      .catch((err) => {
        if (!active) return;
        setPlaces([]);
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [submittedKeyword, regnCd, signguCd, contentTypeId, sort, page]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setSubmittedKeyword(keyword.trim());
  }

  return (
    <section className="stack-lg">
      <div className="panel filter-panel">
        <div className="panel-head">
          <div>
            <h2>국내 관광지 실시간 탐색</h2>
            <p className="muted">
              FastAPI BFF가 <code>KorService2</code> 데이터를 정제·캐싱하고, Supabase 익명 후기 수를 함께 집계합니다.
            </p>
          </div>
          <div className="segmented" role="group" aria-label="보기 전환">
            <button
              type="button"
              className={`seg-btn ${viewMode === "cards" ? "is-active" : ""}`}
              onClick={() => setViewMode("cards")}
            >
              카드 보기
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === "table" ? "is-active" : ""}`}
              onClick={() => setViewMode("table")}
            >
              표 보기
            </button>
          </div>
        </div>

        <form className="filter-grid" onSubmit={handleSearchSubmit}>
          <label className="field">
            <span className="field-label">시·도 (법정동)</span>
            <select
              value={regnCd}
              onChange={(e) => {
                setRegnCd(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전국</option>
              {provinces.length > 0 ? (
                provinces.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name} ({r.code})
                  </option>
                ))
              ) : (
                <>
                  <option value="11">서울특별시 (11)</option>
                  <option value="26">부산광역시 (26)</option>
                  <option value="50">제주특별자치도 (50)</option>
                </>
              )}
            </select>
          </label>

          <label className="field">
            <span className="field-label">시·군·구</span>
            <select
              value={signguCd}
              disabled={!regnCd || districts.length === 0}
              onChange={(e) => {
                setSignguCd(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 시·군·구</option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">정렬</span>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="title_img">제목순 · 사진 우선 (O)</option>
              <option value="modified_img">최신 수정 · 사진 우선 (Q)</option>
              <option value="title">제목순 전체 (A)</option>
              <option value="modified">최신 수정 전체 (C)</option>
            </select>
          </label>

          <label className="field field-search">
            <span className="field-label">키워드 검색</span>
            <div className="input-row">
              <input
                type="search"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="예: 경복궁, 해운대, 한옥마을"
              />
              <button type="submit" className="btn btn-primary">
                검색
              </button>
            </div>
          </label>
        </form>

        <div className="chip-row" role="group" aria-label="관광 타입 필터">
          {CONTENT_TYPES.map((ct) => (
            <button
              key={ct.id || "all"}
              type="button"
              className={`chip ${contentTypeId === ct.id ? "is-active" : ""}`}
              onClick={() => {
                setContentTypeId(ct.id);
                setPage(1);
              }}
            >
              {ct.name}
            </button>
          ))}
        </div>
      </div>

      <div className="result-bar">
        <div className="result-summary">
          <strong>총 {pagination.totalCount.toLocaleString()}곳</strong>
          {submittedKeyword && (
            <span className="pill pill-muted">
              키워드: {submittedKeyword}
              <button
                type="button"
                className="pill-x"
                onClick={() => {
                  setKeyword("");
                  setSubmittedKeyword("");
                  setPage(1);
                }}
                aria-label="키워드 초기화"
              >
                ×
              </button>
            </span>
          )}
        </div>
        {meta && (
          <div className="result-meta">
            <span className="pill pill-subtle">{meta.sourceOperation}</span>
            <span className={`pill ${meta.cached ? "pill-live" : "pill-amber"}`}>
              {meta.stale ? "Stale 캐시" : meta.cached ? "Supabase 캐시 적중" : "실시간 외부 호출"}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          <strong>조회 실패:</strong> {error}
        </div>
      )}

      {loading ? (
        <div className="empty-box">관광 데이터를 불러오는 중입니다...</div>
      ) : places.length === 0 ? (
        <div className="empty-box">조건에 맞는 관광지가 없습니다. 지역이나 키워드를 바꿔 보세요.</div>
      ) : viewMode === "cards" ? (
        <div className="place-grid">
          {places.map((p) => (
            <article key={p.contentId} className="place-card">
              <div
                className="place-thumb"
                onClick={() => onSelectPlace(p)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && onSelectPlace(p)}
              >
                {p.thumbnailUrl ? (
                  <img src={p.thumbnailUrl} alt={p.title} loading="lazy" />
                ) : (
                  <div className="thumb-placeholder">이미지 없음</div>
                )}
                <span className="thumb-badge">{p.contentTypeName}</span>
                {p.postCount > 0 && (
                  <span className="thumb-review-badge">익명 후기 {p.postCount}</span>
                )}
              </div>

              <div className="place-body">
                <h3 className="place-title" onClick={() => onSelectPlace(p)}>
                  {p.title}
                </h3>
                <p className="place-addr">{p.address || "주소 정보 없음"}</p>
                <div className="place-footer">
                  <code className="code-tiny">#{p.contentId}</code>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => onSelectPlace(p)}
                    >
                      상세보기
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-tint"
                      onClick={() => onWriteReviewForPlace(p)}
                    >
                      후기 쓰기
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>contentId</th>
                <th>유형</th>
                <th>장소명</th>
                <th>주소</th>
                <th>좌표 (lat / lng)</th>
                <th>익명 후기</th>
                <th>작업</th>
              </tr>
            </thead>
            <tbody>
              {places.map((p) => (
                <tr key={p.contentId}>
                  <td><code>{p.contentId}</code></td>
                  <td>{p.contentTypeName}</td>
                  <td><strong>{p.title}</strong></td>
                  <td>{p.address || "-"}</td>
                  <td>{p.lat != null ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : "-"}</td>
                  <td><strong>{p.postCount}</strong>건</td>
                  <td>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => onSelectPlace(p)}
                      >
                        상세
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-tint"
                        onClick={() => onWriteReviewForPlace(p)}
                      >
                        후기
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="pager">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={page <= 1}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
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
            onClick={() => setPage((prev) => Math.min(pagination.totalPages, prev + 1))}
          >
            다음 →
          </button>
        </div>
      )}
    </section>
  );
}
