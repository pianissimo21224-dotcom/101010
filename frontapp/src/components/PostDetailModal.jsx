import React, { useEffect, useState } from "react";
import { api, CATEGORY_LABELS, formatKst } from "../api/client";

export default function PostDetailModal({
  postId,
  onClose,
  onOpenPlace,
  onMutated,
  onToast,
}) {
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Edit / Delete / Report post states
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [reportReason, setReportReason] = useState("spam");

  // Comment create state
  const [cNick, setCNick] = useState("");
  const [cPass, setCPass] = useState("");
  const [cBody, setCBody] = useState("");

  async function fetchPost() {
    if (!postId) return;
    setLoading(true);
    setError("");
    try {
      const data = await api.getPostDetail(postId);
      setPost(data);
      setEditTitle(data.title);
      setEditBody(data.body);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchPost();
    setEditing(false);
    setDeletePassword("");
    setEditPassword("");
  }, [postId]);

  if (!postId) return null;

  async function handleUpdatePost(e) {
    e.preventDefault();
    try {
      await api.updatePost(post.id, {
        password: editPassword,
        title: editTitle,
        body: editBody,
      });
      setEditing(false);
      setEditPassword("");
      onToast("게시글이 수정되었습니다.");
      await fetchPost();
      onMutated();
    } catch (err) {
      onToast(err.message);
    }
  }

  async function handleDeletePost(e) {
    e.preventDefault();
    try {
      await api.deletePost(post.id, deletePassword);
      onToast("게시글이 삭제되었습니다.");
      onMutated();
      onClose();
    } catch (err) {
      onToast(err.message);
    }
  }

  async function handleReportPost() {
    try {
      const res = await api.reportPost(post.id, { reason: reportReason });
      onToast(res.blinded ? "신고 누적으로 자동 블라인드 처리되었습니다." : "신고가 접수되었습니다.");
      await fetchPost();
      onMutated();
    } catch (err) {
      onToast(err.message);
    }
  }

  async function handleCreateComment(e) {
    e.preventDefault();
    try {
      await api.createComment(post.id, {
        nickname: cNick.trim() || null,
        password: cPass,
        body: cBody,
      });
      setCNick("");
      setCPass("");
      setCBody("");
      onToast("댓글이 등록되었습니다.");
      await fetchPost();
      onMutated();
    } catch (err) {
      onToast(err.message);
    }
  }

  async function handleDeleteComment(commentId) {
    const pw = window.prompt("댓글 삭제용 비밀번호를 입력하세요:");
    if (!pw) return;
    try {
      await api.deleteComment(commentId, pw);
      onToast("댓글이 삭제되었습니다.");
      await fetchPost();
      onMutated();
    } catch (err) {
      onToast(err.message);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            {post && (
              <div className="pill-row">
                <span className="pill pill-live">{CATEGORY_LABELS[post.category] || post.category}</span>
                <span className="muted">
                  {post.nickname} · 조회 {post.viewCount} · {formatKst(post.createdAt)}
                </span>
              </div>
            )}
            <h2>{post ? post.title : "게시글 보기"}</h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            닫기 ✕
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div className="empty-box">게시글을 불러오는 중입니다...</div>
          ) : error ? (
            <div className="banner banner-error">{error}</div>
          ) : post ? (
            <div className="stack-md">
              {post.place && (
                <div className="linked-place-banner">
                  <span>
                    연결된 관광지: <strong>{post.place.placeTitle || `#${post.place.contentId}`}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-tint"
                    onClick={() => {
                      onClose();
                      onOpenPlace({
                        contentId: post.place.contentId,
                        contentTypeId: post.place.contentTypeId,
                        title: post.place.placeTitle,
                      });
                    }}
                  >
                    관광지 상세 보기 →
                  </button>
                </div>
              )}

              {editing ? (
                <form className="stack-sm detail-section" onSubmit={handleUpdatePost}>
                  <h3>게시글 수정</h3>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                  <textarea
                    required
                    minLength={5}
                    maxLength={5000}
                    rows={5}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                  />
                  <div className="inline-bar">
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="작성 시 비밀번호"
                    />
                    <button type="submit" className="btn btn-sm btn-primary">
                      저장
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setEditing(false)}
                    >
                      취소
                    </button>
                  </div>
                </form>
              ) : (
                <div className="post-body-box">{post.body}</div>
              )}

              {!post.isBlinded && (
                <div className="post-action-bar">
                  <div className="inline-bar">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setEditing((v) => !v)}
                    >
                      {editing ? "수정 닫기" : "수정"}
                    </button>
                    <form className="inline-bar" onSubmit={handleDeletePost}>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="삭제 비밀번호"
                        style={{ maxWidth: 140 }}
                      />
                      <button type="submit" className="btn btn-sm btn-danger">
                        삭제
                      </button>
                    </form>
                  </div>

                  <div className="inline-bar">
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      style={{ maxWidth: 130 }}
                    >
                      <option value="spam">스팸/홍보</option>
                      <option value="abuse">욕설/비방</option>
                      <option value="privacy">개인정보</option>
                      <option value="misleading">허위 정보</option>
                      <option value="other">기타</option>
                    </select>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={handleReportPost}>
                      신고
                    </button>
                  </div>
                </div>
              )}

              <div className="detail-section">
                <h3>댓글 ({post.commentCount}건)</h3>
                {post.comments.length === 0 ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    아직 댓글이 없습니다.
                  </p>
                ) : (
                  <ul className="comment-list">
                    {post.comments.map((c) => (
                      <li key={c.id} className={`comment-item status-${c.status}`}>
                        <div className="comment-top">
                          <strong>{c.nickname}</strong>
                          <span className="muted">{formatKst(c.createdAt)}</span>
                          {c.status === "active" && (
                            <button
                              type="button"
                              className="btn-text-danger"
                              onClick={() => handleDeleteComment(c.id)}
                            >
                              삭제
                            </button>
                          )}
                        </div>
                        <p>{c.body}</p>
                      </li>
                    ))}
                  </ul>
                )}

                {!post.isBlinded && (
                  <form className="stack-sm comment-form" onSubmit={handleCreateComment}>
                    <div className="form-2col">
                      <input
                        type="text"
                        maxLength={20}
                        value={cNick}
                        onChange={(e) => setCNick(e.target.value)}
                        placeholder="닉네임 (비우면 익명)"
                      />
                      <input
                        type="password"
                        required
                        minLength={4}
                        maxLength={32}
                        autoComplete="new-password"
                        value={cPass}
                        onChange={(e) => setCPass(e.target.value)}
                        placeholder="댓글 비밀번호 (4자 이상)"
                      />
                    </div>
                    <div className="input-row">
                      <input
                        type="text"
                        required
                        minLength={1}
                        maxLength={1000}
                        value={cBody}
                        onChange={(e) => setCBody(e.target.value)}
                        placeholder="댓글 내용을 입력하세요"
                      />
                      <button type="submit" className="btn btn-primary">
                        등록
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
