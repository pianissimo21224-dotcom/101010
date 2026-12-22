import React from "react";

export default function HeaderBar({ activeTab, onChangeTab, health }) {
  const dbEngine = health?.databaseEngine;
  const isSupabase = dbEngine === "supabase-postgresql";
  const dbLabel = !health
    ? "백엔드 연결 확인 중"
    : isSupabase
      ? "Supabase PostgreSQL 연결됨"
      : `${dbEngine || "DB"} 연결됨`;

  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <div className="brand-wrap">
          <div className="brand-mark" aria-hidden="true">TB</div>
          <div>
            <div className="brand-title-row">
              <h1>TourBoard</h1>
              <span className={`pill ${isSupabase ? "pill-live" : "pill-muted"}`}>
                <span className="dot" />
                {dbLabel}
              </span>
            </div>
            <p className="brand-sub">한국관광공사 KorService2 탐색 &amp; 익명 여행 커뮤니티</p>
          </div>
        </div>

        <nav className="main-tabs" aria-label="메인 메뉴">
          <button
            type="button"
            className={`nav-tab ${activeTab === "places" ? "is-active" : ""}`}
            onClick={() => onChangeTab("places")}
          >
            관광지 탐색
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "board" ? "is-active" : ""}`}
            onClick={() => onChangeTab("board")}
          >
            익명 게시판
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "status" ? "is-active" : ""}`}
            onClick={() => onChangeTab("status")}
          >
            서버 · DB 현황
          </button>
        </nav>

        <div className="topbar-links">
          <a className="btn btn-sm btn-ghost" href="/api-preview/index.html" target="_blank" rel="noopener noreferrer">
            API 18종 명세
          </a>
          <a className="btn btn-sm btn-ghost" href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener noreferrer">
            Swagger
          </a>
        </div>
      </div>
    </header>
  );
}
