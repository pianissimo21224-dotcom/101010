import React, { useState } from "react";
import { api } from "../api/client";

export default function StatusPanel({ health, onRefresh, onToast }) {
  const [devKey, setDevKey] = useState("");
  const [saving, setSaving] = useState(false);

  const tour = health?.tourApi || {};

  async function handleSaveKey(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveDevServiceKey(devKey.trim());
      setDevKey("");
      onToast(`.env 저장 완료 (길이 ${res.keyLength}자)`);
      await onRefresh();
    } catch (err) {
      onToast(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="stack-md">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>백엔드 · Supabase DB · TourAPI 쿼터 현황</h2>
            <p className="muted">
              FastAPI <code>GET /api/v1/health</code> 실시간 응답입니다.
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onRefresh}>
            새로고침
          </button>
        </div>

        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>항목</th>
                <th>실시간 값</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>서버 / DB 상태</td>
                <td>
                  <strong>{health?.status || "-"}</strong> / {health?.database || "-"}
                </td>
              </tr>
              <tr>
                <td>연결된 DB 엔진</td>
                <td>
                  <code>{health?.databaseEngine || "-"}</code>
                </td>
              </tr>
              <tr>
                <td>Supabase 프로젝트 URL</td>
                <td>
                  {health?.supabaseUrl ? (
                    <code>{health.supabaseUrl}</code>
                  ) : (
                    <span className="muted">로컬 SQLite 모드</span>
                  )}
                </td>
              </tr>
              <tr>
                <td>TourAPI 인증키 설정</td>
                <td>
                  <span className={`pill ${tour.serviceKeyConfigured ? "pill-live" : "pill-amber"}`}>
                    {tour.serviceKeyConfigured ? "설정됨 (.env)" : "미설정"}
                  </span>
                </td>
              </tr>
              <tr>
                <td>오늘 외부 호출 (KST {tour.usageDate || "-"})</td>
                <td>
                  <strong>{tour.upstreamCalls ?? 0}</strong> / {tour.dailyLimit ?? 1000}건
                </td>
              </tr>
              <tr>
                <td>캐시 적중 / Stale 폴백 / 오류</td>
                <td>
                  {tour.cacheHits ?? 0}건 / {tour.staleFallbacks ?? 0}건 / {tour.errorCalls ?? 0}건
                </td>
              </tr>
              <tr>
                <td>잔여 안전 예산 (900건 가드 기준)</td>
                <td>
                  <strong>{tour.remainingSoftBudget ?? 0}</strong>건
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {!tour.serviceKeyConfigured && (
        <div className="panel">
          <h3>로컬 개발용 TourAPI 인증키 등록</h3>
          <p className="muted" style={{ marginTop: 4 }}>
            <code>.env</code> 파일에 저장되며 Git에는 절대 커밋되지 않습니다.
          </p>
          <form className="input-row" style={{ marginTop: 10 }} onSubmit={handleSaveKey}>
            <input
              type="password"
              required
              minLength={20}
              maxLength={250}
              value={devKey}
              onChange={(e) => setDevKey(e.target.value)}
              placeholder="공공데이터포털 일반 인증키(Decoding) 붙여넣기"
            />
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "저장 중..." : ".env에 저장"}
            </button>
          </form>
        </div>
      )}

      <div className="panel">
        <h3>연결된 로컬 개발 도구</h3>
        <div className="btn-row" style={{ marginTop: 10 }}>
          <a className="btn btn-ghost" href="/api-preview/index.html" target="_blank" rel="noopener noreferrer">
            KorService2 18종 API 명세 미리보기
          </a>
          <a className="btn btn-ghost" href="/api-preview/backend-viewer.html" target="_blank" rel="noopener noreferrer">
            구 백엔드 표 뷰어
          </a>
          <a className="btn btn-ghost" href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener noreferrer">
            FastAPI Swagger (/docs)
          </a>
        </div>
      </div>
    </section>
  );
}
