import asyncio
import math
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_app_settings,
    get_client_ip_hash,
    get_db,
    get_rate_limiter,
    get_tour_client,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.core.rate_limit import SlidingWindowRateLimiter
from app.schemas.common import CONTENT_TYPE_MAP
from app.schemas.tour import (
    PlaceDetailResponse,
    PlaceListResponse,
    RegionListResponse,
)
from app.services import board_service
from app.services.tour_client import TourApiClient
from app.services.tour_normalizer import (
    extract_items,
    normalize_place_detail,
    normalize_place_list,
    normalize_regions,
)

router = APIRouter(tags=["tour"])

SORT_TO_ARRANGE: Dict[str, str] = {
    "title": "A",
    "modified": "C",
    "created": "D",
    "title_img": "O",
    "modified_img": "Q",
    "created_img": "R",
}

SortOption = Literal["title", "modified", "created", "title_img", "modified_img", "created_img"]


def _enforce_tour_rate_limit(
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    settings: Settings,
) -> None:
    if settings.rate_limit_enabled:
        limiter.check_and_record("tour_read", ip_hash, limits=[(60, 60)])


@router.get(
    "/regions",
    response_model=RegionListResponse,
    summary="법정동 시·도 / 시·군·구 코드 조회 (ldongCode2)",
)
async def get_regions(
    regnCd: Optional[str] = Query(
        default=None, description="법정동 시도코드 (미입력 시 시·도 목록, 예: 11 입력 시 서울시 구 목록)"
    ),
    tour_client: TourApiClient = Depends(get_tour_client),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, Any]:
    _enforce_tour_rate_limit(ip_hash, limiter, settings)

    extra: Dict[str, Any] = {
        "numOfRows": 100,
        "pageNo": 1,
        "lDongListYn": "N",
    }
    if regnCd and regnCd.strip():
        extra["lDongRegnCd"] = regnCd.strip()

    payload, cached, stale = await tour_client.call_operation("ldongCode2", extra)
    items = normalize_regions(payload)
    return {
        "items": items,
        "meta": {"cached": cached, "stale": stale},
    }


@router.get(
    "/places",
    response_model=PlaceListResponse,
    summary="관광지 지역·키워드 통합 목록 조회 (areaBasedList2 / searchKeyword2)",
)
async def list_places(
    q: Optional[str] = Query(default=None, min_length=1, max_length=50, description="검색 키워드"),
    regnCd: Optional[str] = Query(default=None, description="법정동 시도 코드 (lDongRegnCd)"),
    signguCd: Optional[str] = Query(default=None, description="법정동 시군구 코드 (regnCd 필수)"),
    contentTypeId: Optional[str] = Query(default=None, description="관광 타입 ID (12~39)"),
    sort: SortOption = Query(default="title", description="정렬 옵션"),
    page: int = Query(default=1, ge=1, le=500),
    size: int = Query(default=12, ge=1, le=40),
    db: AsyncSession = Depends(get_db),
    tour_client: TourApiClient = Depends(get_tour_client),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, Any]:
    _enforce_tour_rate_limit(ip_hash, limiter, settings)

    if signguCd and not regnCd:
        raise AppError(
            status_code=422,
            code="MISSING_PARENT_REGION",
            message="signguCd(시군구 코드)를 지정할 때는 regnCd(시도 코드)가 반드시 필요합니다.",
        )

    if contentTypeId and contentTypeId not in CONTENT_TYPE_MAP:
        raise AppError(
            status_code=422,
            code="INVALID_CONTENT_TYPE_ID",
            message="지원하지 않는 contentTypeId입니다.",
            details={"allowed": list(CONTENT_TYPE_MAP.keys())},
        )

    keyword = q.strip() if q else ""
    operation = "searchKeyword2" if keyword else "areaBasedList2"
    extra: Dict[str, Any] = {
        "numOfRows": size,
        "pageNo": page,
        "arrange": SORT_TO_ARRANGE[sort],
    }
    if keyword:
        extra["keyword"] = keyword
    if regnCd and regnCd.strip():
        extra["lDongRegnCd"] = regnCd.strip()
    if signguCd and signguCd.strip():
        extra["lDongSignguCd"] = signguCd.strip()
    if contentTypeId:
        extra["contentTypeId"] = contentTypeId

    payload, cached, stale = await tour_client.call_operation(operation, extra)
    raw_items = extract_items(payload)
    content_ids = [str(row.get("contentid", "")).strip() for row in raw_items]
    post_counts = await board_service.get_post_counts_by_content_ids(db, content_ids)
    items, total_count = normalize_place_list(payload, post_counts=post_counts)
    total_pages = math.ceil(total_count / size) if total_count > 0 else 0

    return {
        "items": items,
        "pagination": {
            "page": page,
            "size": size,
            "totalCount": total_count,
            "totalPages": total_pages,
        },
        "meta": {
            "sourceOperation": operation,
            "cached": cached,
            "stale": stale,
        },
    }


async def _safe_optional_call(
    tour_client: TourApiClient,
    operation: str,
    params: Dict[str, Any],
) -> Tuple[Optional[Dict[str, Any]], bool, bool, Optional[str]]:
    try:
        payload, cached, stale = await tour_client.call_operation(operation, params)
        return payload, cached, stale, None
    except AppError as exc:
        return None, False, False, f"{operation}: {exc.code}"


@router.get(
    "/places/{content_id}",
    response_model=PlaceDetailResponse,
    summary="관광지 통합 상세 조회 (detailCommon2 + Intro2 + Info2 + Image2 + 연관 게시글)",
)
async def get_place_detail(
    content_id: str,
    contentTypeId: Optional[str] = Query(
        default=None, description="관광 타입 ID (전달 시 4개 상세 API 즉시 병렬 호출)"
    ),
    includeRecentPosts: bool = Query(default=True, description="연관 익명 게시글 포함 여부"),
    db: AsyncSession = Depends(get_db),
    tour_client: TourApiClient = Depends(get_tour_client),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, Any]:
    _enforce_tour_rate_limit(ip_hash, limiter, settings)

    cid = content_id.strip()
    if not cid.isdigit():
        raise AppError(422, "INVALID_CONTENT_ID", "contentId는 숫자 형식이어야 합니다.")

    if contentTypeId and contentTypeId not in CONTENT_TYPE_MAP:
        raise AppError(
            status_code=422,
            code="INVALID_CONTENT_TYPE_ID",
            message="지원하지 않는 contentTypeId입니다.",
        )

    common_params = {"contentId": cid, "numOfRows": 1, "pageNo": 1}
    image_params = {"contentId": cid, "imageYN": "Y", "numOfRows": 20, "pageNo": 1}

    cached_parts: List[str] = []
    stale_parts: List[str] = []
    partial_warnings: List[str] = []

    if contentTypeId:
        typed_params = {
            "contentId": cid,
            "contentTypeId": contentTypeId,
            "numOfRows": 20,
            "pageNo": 1,
        }
        common_task = tour_client.call_operation("detailCommon2", common_params)
        intro_task = _safe_optional_call(tour_client, "detailIntro2", typed_params)
        info_task = _safe_optional_call(tour_client, "detailInfo2", typed_params)
        image_task = _safe_optional_call(tour_client, "detailImage2", image_params)

        (common_payload, common_cached, common_stale), intro_res, info_res, image_res = (
            await asyncio.gather(common_task, intro_task, info_task, image_task)
        )
    else:
        common_payload, common_cached, common_stale = await tour_client.call_operation(
            "detailCommon2", common_params
        )
        common_items = extract_items(common_payload)
        if not common_items:
            raise AppError(404, "PLACE_NOT_FOUND", "해당 관광지 정보를 찾을 수 없습니다.")
        detected_type = str(common_items[0].get("contenttypeid", "")).strip()
        if detected_type:
            typed_params = {
                "contentId": cid,
                "contentTypeId": detected_type,
                "numOfRows": 20,
                "pageNo": 1,
            }
            intro_res, info_res, image_res = await asyncio.gather(
                _safe_optional_call(tour_client, "detailIntro2", typed_params),
                _safe_optional_call(tour_client, "detailInfo2", typed_params),
                _safe_optional_call(tour_client, "detailImage2", image_params),
            )
        else:
            intro_res = (None, False, False, "detailIntro2: MISSING_CONTENT_TYPE")
            info_res = (None, False, False, "detailInfo2: MISSING_CONTENT_TYPE")
            image_res = await _safe_optional_call(tour_client, "detailImage2", image_params)

    if common_cached:
        cached_parts.append("detailCommon2")
    if common_stale:
        stale_parts.append("detailCommon2")

    for op_name, (op_payload, op_cached, op_stale, op_warn) in (
        ("detailIntro2", intro_res),
        ("detailInfo2", info_res),
        ("detailImage2", image_res),
    ):
        if op_payload is not None and op_cached:
            cached_parts.append(op_name)
        if op_payload is not None and op_stale:
            stale_parts.append(op_name)
        if op_warn:
            partial_warnings.append(op_warn)

    normalized = normalize_place_detail(
        common_payload=common_payload,
        intro_payload=intro_res[0],
        info_payload=info_res[0],
        image_payload=image_res[0],
    )
    if normalized is None:
        raise AppError(404, "PLACE_NOT_FOUND", "해당 관광지 정보를 찾을 수 없습니다.")

    if includeRecentPosts:
        post_count, recent_posts = await board_service.get_recent_posts_for_place(db, cid, limit=5)
    else:
        counts = await board_service.get_post_counts_by_content_ids(db, [cid])
        post_count, recent_posts = counts.get(cid, 0), []

    normalized["community"] = {
        "postCount": post_count,
        "recentPosts": recent_posts,
    }
    normalized["meta"] = {
        "cachedParts": cached_parts,
        "staleParts": stale_parts,
        "partialWarnings": partial_warnings,
    }
    return normalized
