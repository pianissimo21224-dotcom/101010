from typing import Any, Dict

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_app_settings, get_db, get_tour_client
from app.core.config import DEFAULT_ENV_FILE, Settings
from app.core.errors import AppError
from app.schemas.common import BOARD_CATEGORIES, CONTENT_TYPE_MAP, REPORT_REASONS
from app.services.tour_client import TourApiClient

router = APIRouter(tags=["system"])

LOCAL_DEV_HOSTS = {"127.0.0.1", "::1", "localhost"}


class DevServiceKeyRequest(BaseModel):
    serviceKey: str = Field(..., min_length=20, max_length=250)


@router.get("/health", summary="서버·DB 상태 및 일일 TourAPI 예산 확인")
async def health_check(
    request: Request,
    db: AsyncSession = Depends(get_db),
    tour_client: TourApiClient = Depends(get_tour_client),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, Any]:
    await db.execute(text("SELECT 1"))
    usage = await tour_client.get_today_usage(db)
    dialect = request.app.state.engine.dialect.name
    is_supabase = dialect == "postgresql" and (
        "supabase" in settings.database_url or bool(settings.supabase_url)
    )
    return {
        "status": "ok",
        "database": "connected",
        "databaseEngine": "supabase-postgresql" if is_supabase else dialect,
        "supabaseUrl": settings.supabase_url or None,
        "tourApi": usage,
    }


@router.get("/meta/content-types", summary="관광 타입 · 게시판 카테고리 · 신고 사유 메타 목록")
async def get_meta() -> Dict[str, Any]:
    return {
        "contentTypes": [
            {"id": cid, "name": name} for cid, name in CONTENT_TYPE_MAP.items()
        ],
        "boardCategories": BOARD_CATEGORIES,
        "reportReasons": REPORT_REASONS,
    }


@router.post(
    "/dev/service-key",
    summary="[로컬 전용] .env에 TourAPI 인증키 저장 및 즉시 반영",
)
async def save_dev_service_key(
    payload: DevServiceKeyRequest,
    request: Request,
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, Any]:
    client_host = request.client.host if request.client else ""
    if not settings.dev_key_setup_enabled or client_host not in LOCAL_DEV_HOSTS:
        raise AppError(
            status_code=403,
            code="DEV_LOCAL_ONLY",
            message="로컬(127.0.0.1) 개발 환경에서만 사용할 수 있는 기능입니다.",
        )

    raw_key = payload.serviceKey.strip()
    if any(ch.isspace() for ch in raw_key):
        raise AppError(
            status_code=422,
            code="INVALID_SERVICE_KEY_FORMAT",
            message="인증키에 공백이나 줄바꿈이 포함되어 있습니다. 인증키 값만 복사해 붙여넣어 주세요.",
        )

    is_encoded = "%" in raw_key
    enc_str = "true" if is_encoded else "false"

    if DEFAULT_ENV_FILE.exists():
        lines = DEFAULT_ENV_FILE.read_text(encoding="utf-8").splitlines()
    else:
        lines = []

    out = []
    found_key = False
    found_enc = False
    for line in lines:
        if line.startswith("TOUR_API_SERVICE_KEY="):
            out.append(f"TOUR_API_SERVICE_KEY={raw_key}")
            found_key = True
        elif line.startswith("TOUR_API_KEY_ENCODED="):
            out.append(f"TOUR_API_KEY_ENCODED={enc_str}")
            found_enc = True
        else:
            out.append(line)

    if not found_key:
        out.append(f"TOUR_API_SERVICE_KEY={raw_key}")
    if not found_enc:
        out.append(f"TOUR_API_KEY_ENCODED={enc_str}")

    DEFAULT_ENV_FILE.write_text("\n".join(out) + "\n", encoding="utf-8")

    # Apply immediately in memory so no manual server restart is needed
    settings.tour_api_service_key = raw_key
    settings.tour_api_key_encoded = is_encoded

    return {
        "saved": True,
        "keyLength": len(raw_key),
        "encoded": is_encoded,
    }
