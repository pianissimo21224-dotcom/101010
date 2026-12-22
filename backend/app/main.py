from contextlib import asynccontextmanager
from typing import AsyncIterator, Optional

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
import httpx

from app.api.v1.router import api_v1_router
from app.core.config import REPO_ROOT, Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.rate_limit import SlidingWindowRateLimiter, ViewDebounceCache
from app.db.session import create_engine_and_sessionmaker, init_db_tables
from app.services.tour_client import TourApiClient


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine, session_factory = create_engine_and_sessionmaker(cfg.resolved_database_url)
        await init_db_tables(engine)

        http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(cfg.tour_api_timeout_seconds),
            follow_redirects=True,
        )
        tour_client = TourApiClient(
            settings=cfg,
            session_factory=session_factory,
            http_client=http_client,
        )
        await tour_client.cleanup_old_cache(retention_days=7)

        app.state.settings = cfg
        app.state.engine = engine
        app.state.session_factory = session_factory
        app.state.http_client = http_client
        app.state.tour_client = tour_client
        app.state.rate_limiter = SlidingWindowRateLimiter()
        app.state.view_cache = ViewDebounceCache(ttl_seconds=600)

        try:
            yield
        finally:
            await http_client.aclose()
            await engine.dispose()

    app = FastAPI(
        title="한국관광공사 TourAPI × 익명 게시판 API",
        version="0.1.0",
        description=(
            "공공데이터포털 한국관광공사_국문 관광정보 서비스_GW(KorService2) BFF 및 "
            "관광지 연계 익명 게시판 REST API"
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(api_v1_router)

    legacy_preview_dir = REPO_ROOT / "frontapp" / "public" / "api-preview"
    allowed_frontend_files = {
        "index.html": "text/html; charset=utf-8",
        "backend-viewer.html": "text/html; charset=utf-8",
        "styles.css": "text/css; charset=utf-8",
        "data.js": "application/javascript; charset=utf-8",
        "app.js": "application/javascript; charset=utf-8",
        "backend-viewer.js": "application/javascript; charset=utf-8",
    }

    @app.get("/", include_in_schema=False)
    async def root():
        return {
            "service": "tour-board-backend",
            "docs": "/docs",
            "frontapp": "http://127.0.0.1:5173",
            "viewer": "/backend-viewer.html",
            "preview": "/index.html",
            "health": "/api/v1/health",
        }

    @app.get("/favicon.ico", include_in_schema=False)
    async def favicon():
        return Response(status_code=204)

    @app.get("/viewer", include_in_schema=False)
    async def viewer_alias():
        target = legacy_preview_dir / "backend-viewer.html"
        if not target.is_file():
            raise HTTPException(status_code=404, detail="Not found")
        return FileResponse(target, media_type="text/html; charset=utf-8")

    @app.get("/{filename}", include_in_schema=False)
    async def serve_allowlisted_frontend(filename: str):
        media_type = allowed_frontend_files.get(filename)
        if not media_type:
            raise HTTPException(status_code=404, detail="Not found")
        target = legacy_preview_dir / filename
        if not target.is_file():
            raise HTTPException(status_code=404, detail="Not found")
        return FileResponse(target, media_type=media_type)

    return app


app = create_app()
