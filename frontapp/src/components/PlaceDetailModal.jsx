import React, { useEffect, useState } from "react";
import { api, CATEGORY_LABELS, formatKst } from "../api/client";

export default function PlaceDetailModal({
  placeRef,
  onClose,
  onWriteReview,
  onOpenPost,
  onHealthRefresh,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    if (!placeRef?.contentId) return;
    let active = true;
    setLoading(true);
    setError("");
    setActiveImage(0);

    api
      .getPlaceDetail(placeRef.contentId, placeRef.contentTypeId || "")
      .then((res) => {
        if (!active) return;
        setData(res);
        if (onHealthRefresh) onHealthRefresh();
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
  }, [placeRef?.contentId, placeRef?.contentTypeId]);

  if (!placeRef) return null;

  const images = data?.images || [];
  const heroUrl = images[activeImage]?.url || data?.place?.imageUrl || data?.place?.thumbnailUrl || "";

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="pill-row">
              <span className="pill pill-live">{data?.place?.contentTypeName || "관광정보"}</span>
              <code className="code-tiny">contentId: {placeRef.contentId}</code>
            </div>
            <h2>{data?.place?.title || placeRef.title || "상세 정보"}</h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            닫기 ✕
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div className="empty-box">상세 4종 API를 병렬 조회하고 있습니다...</div>
          ) : error ? (
            <div className="banner banner-error">{error}</div>
          ) : data ? (
            <div className="stack-md">
              {heroUrl && (
                <div className="gallery-box">
                  <img className="gallery-hero" src={heroUrl} alt={data.place.title} />
                  {images.length > 1 && (
                    <div className="gallery-thumbs">
                      {images.slice(0, 8).map((img, idx) => (
                        <button
                          key={img.url + idx}
                          type="button"
                          className={`thumb-btn ${idx === activeImage ? "is-active" : ""}`}
                          onClick={() => setActiveImage(idx)}
                        >
                          <img src={img.thumbUrl || img.url} alt={img.caption || `사진 ${idx + 1}`} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {data.place.overview && (
                <div className="detail-section">
                  <h3>개요</h3>
                  <p className="overview-text">{data.place.overview}</p>
                </div>
              )}

              <div className="detail-section">
                <h3>이용 안내</h3>
                <dl className="kv-grid">
                  <div className="kv-card">
                    <dt>주소</dt>
                    <dd>{data.place.address || "-"}</dd>
                  </div>
                  <div className="kv-card">
                    <dt>전화 / 문의</dt>
                    <dd>{data.intro.summary.contact || data.place.tel || "-"}</dd>
                  </div>
                  <div className="kv-card">
                    <dt>이용시간</dt>
                    <dd>{data.intro.summary.hours || "-"}</dd>
                  </div>
                  <div className="kv-card">
                    <dt>쉬는날</dt>
                    <dd>{data.intro.summary.closedDays || "-"}</dd>
                  </div>
                  <div className="kv-card">
                    <dt>주차</dt>
                    <dd>{data.intro.summary.parking || "-"}</dd>
                  </div>
                  <div className="kv-card">
                    <dt>홈페이지</dt>
                    <dd>
                      {data.place.homepageUrl ? (
                        <a href={data.place.homepageUrl} target="_blank" rel="noopener noreferrer">
                          {data.place.homepageUrl}
                        </a>
                      ) : (
                        "-"
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              {data.extraInfos?.length > 0 && (
                <div className="detail-section">
                  <h3>추가 상세 정보</h3>
                  <div className="extra-list">
                    {data.extraInfos.map((info, i) => (
                      <div key={i} className="extra-item">
                        <strong>{info.title}</strong>
                        <p>{info.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="detail-section community-box">
                <div className="panel-head">
                  <div>
                    <h3>이 장소의 익명 후기 · 질문 ({data.community.postCount}건)</h3>
                    <p className="muted">Supabase DB에 저장된 실제 방문자 익명 게시글입니다.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onWriteReview(data.place)}
                  >
                    이 장소 후기 쓰기
                  </button>
                </div>

                {data.community.recentPosts.length === 0 ? (
                  <p className="muted" style={{ marginTop: 10 }}>
                    아직 등록된 후기가 없습니다. 첫 번째 후기를 남겨 보세요!
                  </p>
                ) : (
                  <ul className="mini-post-list">
                    {data.community.recentPosts.map((post) => (
                      <li key={post.id}>
                        <button
                          type="button"
                          className="mini-post-btn"
                          onClick={() => onOpenPost(post.id)}
                        >
                          <span className="pill pill-subtle">
                            {CATEGORY_LABELS[post.category] || post.category}
                          </span>
                          <span className="mini-post-title">{post.title}</span>
                          <span className="muted">
                            {post.nickname} · 댓글 {post.commentCount} · {formatKst(post.createdAt)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="muted small-note">
                캐시 적중 파트: {data.meta.cachedParts.join(", ") || "없음 (신규 호출)"}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
