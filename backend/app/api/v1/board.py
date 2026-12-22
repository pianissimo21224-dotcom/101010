from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Body, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_app_settings,
    get_client_ip_hash,
    get_db,
    get_rate_limiter,
    get_tour_client,
    get_view_cache,
)
from app.core.config import Settings
from app.core.rate_limit import SlidingWindowRateLimiter, ViewDebounceCache
from app.schemas.board import (
    CategoryLiteral,
    CommentCreate,
    CommentOut,
    CommentUpdate,
    DeleteResponse,
    PasswordConfirm,
    PostCreate,
    PostDetailResponse,
    PostListItem,
    PostListResponse,
    PostUpdate,
    ReportCreate,
    ReportResponse,
)
from app.services import board_service
from app.services.tour_client import TourApiClient

router = APIRouter(tags=["board"])

PostSortOption = Literal["latest", "views", "comments"]


@router.get("/posts", response_model=PostListResponse, summary="익명 게시글 목록 조회")
async def get_posts(
    category: Optional[CategoryLiteral] = Query(default=None),
    contentId: Optional[str] = Query(default=None, description="특정 관광지 contentId 필터"),
    q: Optional[str] = Query(default=None, max_length=60, description="제목·본문·장소명 검색"),
    sort: PostSortOption = Query(default="latest"),
    page: int = Query(default=1, ge=1, le=500),
    size: int = Query(default=15, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    return await board_service.list_posts(
        db=db,
        category=category,
        content_id=contentId.strip() if contentId else None,
        q=q,
        sort=sort,
        page=page,
        size=size,
    )


@router.post(
    "/posts",
    response_model=PostListItem,
    status_code=status.HTTP_201_CREATED,
    summary="익명 게시글 작성",
)
async def create_post(
    payload: PostCreate,
    db: AsyncSession = Depends(get_db),
    tour_client: TourApiClient = Depends(get_tour_client),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> PostListItem:
    if settings.rate_limit_enabled:
        limiter.check_and_record("post_create", ip_hash, limits=[(2, 60), (10, 3600)])
    return await board_service.create_post(
        db=db,
        payload=payload,
        ip_hash=ip_hash,
        tour_client=tour_client,
    )


@router.get(
    "/posts/{post_id}",
    response_model=PostDetailResponse,
    summary="익명 게시글 상세 및 댓글 조회",
)
async def get_post_detail(
    post_id: int,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    view_cache: ViewDebounceCache = Depends(get_view_cache),
) -> PostDetailResponse:
    return await board_service.get_post_detail(
        db=db,
        post_id=post_id,
        ip_hash=ip_hash,
        view_cache=view_cache,
    )


@router.patch(
    "/posts/{post_id}",
    response_model=PostListItem,
    summary="익명 게시글 수정 (비밀번호 검증)",
)
async def update_post(
    post_id: int,
    payload: PostUpdate,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> PostListItem:
    return await board_service.update_post(
        db=db,
        post_id=post_id,
        payload=payload,
        ip_hash=ip_hash,
        limiter=limiter,
        rate_limit_enabled=settings.rate_limit_enabled,
    )


@router.delete(
    "/posts/{post_id}",
    response_model=DeleteResponse,
    summary="익명 게시글 삭제 (비밀번호 검증 · 소프트 삭제)",
)
async def delete_post(
    post_id: int,
    payload: PasswordConfirm = Body(...),
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, bool]:
    return await board_service.delete_post(
        db=db,
        post_id=post_id,
        password=payload.password,
        ip_hash=ip_hash,
        limiter=limiter,
        rate_limit_enabled=settings.rate_limit_enabled,
    )


@router.post(
    "/posts/{post_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
    summary="익명 댓글 작성",
)
async def create_comment(
    post_id: int,
    payload: CommentCreate,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> CommentOut:
    if settings.rate_limit_enabled:
        limiter.check_and_record("comment_create", ip_hash, limits=[(5, 60), (30, 3600)])
    return await board_service.create_comment(
        db=db,
        post_id=post_id,
        payload=payload,
        ip_hash=ip_hash,
    )


@router.patch(
    "/comments/{comment_id}",
    response_model=CommentOut,
    summary="익명 댓글 수정 (비밀번호 검증)",
)
async def update_comment(
    comment_id: int,
    payload: CommentUpdate,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> CommentOut:
    return await board_service.update_comment(
        db=db,
        comment_id=comment_id,
        payload=payload,
        ip_hash=ip_hash,
        limiter=limiter,
        rate_limit_enabled=settings.rate_limit_enabled,
    )


@router.delete(
    "/comments/{comment_id}",
    response_model=DeleteResponse,
    summary="익명 댓글 삭제 (비밀번호 검증 · 소프트 삭제)",
)
async def delete_comment(
    comment_id: int,
    payload: PasswordConfirm = Body(...),
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, bool]:
    return await board_service.delete_comment(
        db=db,
        comment_id=comment_id,
        password=payload.password,
        ip_hash=ip_hash,
        limiter=limiter,
        rate_limit_enabled=settings.rate_limit_enabled,
    )


@router.post(
    "/posts/{post_id}/reports",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="게시글 신고 (중복 방지 · 임계치 도달 시 자동 블라인드)",
)
async def report_post(
    post_id: int,
    payload: ReportCreate,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, bool]:
    if settings.rate_limit_enabled:
        limiter.check_and_record("report_create", ip_hash, limits=[(5, 60), (20, 3600)])
    return await board_service.report_target(
        db=db,
        target_type="post",
        target_id=post_id,
        payload=payload,
        ip_hash=ip_hash,
        blind_threshold=settings.report_blind_threshold,
    )


@router.post(
    "/comments/{comment_id}/reports",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="댓글 신고 (중복 방지 · 임계치 도달 시 자동 블라인드)",
)
async def report_comment(
    comment_id: int,
    payload: ReportCreate,
    db: AsyncSession = Depends(get_db),
    ip_hash: str = Depends(get_client_ip_hash),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_app_settings),
) -> Dict[str, bool]:
    if settings.rate_limit_enabled:
        limiter.check_and_record("report_create", ip_hash, limits=[(5, 60), (20, 3600)])
    return await board_service.report_target(
        db=db,
        target_type="comment",
        target_id=comment_id,
        payload=payload,
        ip_hash=ip_hash,
        blind_threshold=settings.report_blind_threshold,
    )
