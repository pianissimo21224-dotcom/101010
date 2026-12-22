from datetime import datetime, timezone
import math
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.rate_limit import SlidingWindowRateLimiter, ViewDebounceCache
from app.core.security import hash_password, verify_password
from app.db.models import Comment, Post, Report
from app.schemas.board import (
    CommentCreate,
    CommentOut,
    CommentUpdate,
    PostCreate,
    PostDetailResponse,
    PostListItem,
    PostPlaceRef,
    PostUpdate,
    ReportCreate,
)
from app.services.tour_client import TourApiClient
from app.services.tour_normalizer import clean_html_text, extract_items

BLINDED_POST_MESSAGE = "신고가 누적되어 숨김 처리된 게시글입니다."
DELETED_COMMENT_MESSAGE = "삭제된 댓글입니다."
BLINDED_COMMENT_MESSAGE = "신고가 누적되어 숨김 처리된 댓글입니다."


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _post_place_ref(post: Post) -> Optional[PostPlaceRef]:
    if not post.content_id:
        return None
    return PostPlaceRef(
        contentId=post.content_id,
        contentTypeId=post.content_type_id,
        placeTitle=post.place_title,
        placeAddr=post.place_addr,
    )


def _to_post_list_item(post: Post) -> PostListItem:
    return PostListItem(
        id=post.id,
        category=post.category,
        nickname=post.nickname,
        title=post.title,
        place=_post_place_ref(post),
        viewCount=post.view_count,
        commentCount=post.comment_count,
        createdAt=post.created_at,
        updatedAt=post.updated_at,
    )


def _to_comment_out(comment: Comment) -> CommentOut:
    if comment.status == "deleted":
        body = DELETED_COMMENT_MESSAGE
        nickname = "익명"
    elif comment.status == "blinded":
        body = BLINDED_COMMENT_MESSAGE
        nickname = "익명"
    else:
        body = comment.body
        nickname = comment.nickname
    return CommentOut(
        id=comment.id,
        postId=comment.post_id,
        nickname=nickname,
        body=body,
        status=comment.status,
        createdAt=comment.created_at,
        updatedAt=comment.updated_at,
    )


async def get_post_counts_by_content_ids(
    db: AsyncSession, content_ids: List[str]
) -> Dict[str, int]:
    cleaned = [cid for cid in content_ids if cid]
    if not cleaned:
        return {}
    stmt = (
        select(Post.content_id, func.count(Post.id))
        .where(Post.status == "active", Post.content_id.in_(cleaned))
        .group_by(Post.content_id)
    )
    rows = (await db.execute(stmt)).all()
    return {str(cid): int(cnt) for cid, cnt in rows if cid is not None}


async def get_recent_posts_for_place(
    db: AsyncSession, content_id: str, limit: int = 5
) -> Tuple[int, List[Dict[str, Any]]]:
    count_stmt = select(func.count(Post.id)).where(
        Post.status == "active", Post.content_id == content_id
    )
    total = int((await db.execute(count_stmt)).scalar_one() or 0)
    if total == 0:
        return 0, []

    rows_stmt = (
        select(Post)
        .where(Post.status == "active", Post.content_id == content_id)
        .order_by(Post.created_at.desc(), Post.id.desc())
        .limit(limit)
    )
    posts = (await db.execute(rows_stmt)).scalars().all()
    recent = [
        {
            "id": p.id,
            "category": p.category,
            "nickname": p.nickname,
            "title": p.title,
            "commentCount": p.comment_count,
            "createdAt": p.created_at,
        }
        for p in posts
    ]
    return total, recent


async def list_posts(
    db: AsyncSession,
    category: Optional[str] = None,
    content_id: Optional[str] = None,
    q: Optional[str] = None,
    sort: str = "latest",
    page: int = 1,
    size: int = 15,
) -> Dict[str, Any]:
    filters = [Post.status == "active"]
    if category:
        filters.append(Post.category == category)
    if content_id:
        filters.append(Post.content_id == content_id)
    if q and q.strip():
        like_term = f"%{q.strip()}%"
        filters.append(
            or_(
                Post.title.ilike(like_term),
                Post.body.ilike(like_term),
                Post.place_title.ilike(like_term),
            )
        )

    total_stmt = select(func.count(Post.id)).where(*filters)
    total_count = int((await db.execute(total_stmt)).scalar_one() or 0)
    total_pages = math.ceil(total_count / size) if total_count > 0 else 0

    if sort == "views":
        order_by = (Post.view_count.desc(), Post.id.desc())
    elif sort == "comments":
        order_by = (Post.comment_count.desc(), Post.id.desc())
    else:
        order_by = (Post.created_at.desc(), Post.id.desc())

    offset = (page - 1) * size
    items_stmt = (
        select(Post).where(*filters).order_by(*order_by).offset(offset).limit(size)
    )
    posts = (await db.execute(items_stmt)).scalars().all()

    return {
        "items": [_to_post_list_item(p) for p in posts],
        "pagination": {
            "page": page,
            "size": size,
            "totalCount": total_count,
            "totalPages": total_pages,
        },
    }


async def create_post(
    db: AsyncSession,
    payload: PostCreate,
    ip_hash: str,
    tour_client: Optional[TourApiClient] = None,
) -> PostListItem:
    place_title = payload.placeTitle
    place_addr = payload.placeAddr
    content_type_id = payload.contentTypeId

    # If contentId is provided and we have cached detailCommon2, enrich snapshot without upstream call
    if payload.contentId and tour_client is not None:
        cached_common = await tour_client.get_cached_payload_only(
            "detailCommon2",
            {
                "MobileOS": tour_client._settings.tour_api_mobile_os,
                "MobileApp": tour_client._settings.tour_api_mobile_app,
                "_type": "json",
                "contentId": payload.contentId,
                "numOfRows": "1",
                "pageNo": "1",
            },
        )
        items = extract_items(cached_common)
        if items:
            first = items[0]
            place_title = clean_html_text(first.get("title")) or place_title
            addr1 = clean_html_text(first.get("addr1"))
            addr2 = clean_html_text(first.get("addr2"))
            place_addr = (f"{addr1} {addr2}".strip() if addr2 else addr1) or place_addr
            content_type_id = str(first.get("contenttypeid", "")).strip() or content_type_id

    now = _utc_now()
    post = Post(
        category=payload.category,
        content_id=payload.contentId,
        content_type_id=content_type_id,
        place_title=place_title,
        place_addr=place_addr,
        nickname=payload.nickname or "익명",
        password_hash=hash_password(payload.password),
        title=payload.title,
        body=payload.body,
        ip_hash=ip_hash,
        view_count=0,
        comment_count=0,
        report_count=0,
        status="active",
        created_at=now,
        updated_at=now,
    )
    db.add(post)
    await db.commit()
    await db.refresh(post)
    return _to_post_list_item(post)


async def get_post_detail(
    db: AsyncSession,
    post_id: int,
    ip_hash: str,
    view_cache: ViewDebounceCache,
) -> PostDetailResponse:
    post = await db.get(Post, post_id)
    if post is None or post.status == "deleted":
        raise AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.")

    if post.status == "active" and view_cache.should_increment(post.id, ip_hash):
        post.view_count += 1
        await db.commit()
        await db.refresh(post)

    comments_stmt = (
        select(Comment)
        .where(Comment.post_id == post.id)
        .order_by(Comment.created_at.asc(), Comment.id.asc())
    )
    comments = (await db.execute(comments_stmt)).scalars().all()

    is_blinded = post.status == "blinded"
    return PostDetailResponse(
        id=post.id,
        category=post.category,
        nickname="익명" if is_blinded else post.nickname,
        title=BLINDED_POST_MESSAGE if is_blinded else post.title,
        body=BLINDED_POST_MESSAGE if is_blinded else post.body,
        status=post.status,
        isBlinded=is_blinded,
        place=_post_place_ref(post),
        viewCount=post.view_count,
        commentCount=post.comment_count,
        createdAt=post.created_at,
        updatedAt=post.updated_at,
        comments=[_to_comment_out(c) for c in comments],
    )


def _verify_password_with_limit(
    raw_password: str,
    password_hash: str,
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    rate_limit_enabled: bool,
) -> None:
    if rate_limit_enabled:
        limiter.check_only("password_fail", ip_hash, max_events=10, window_seconds=600)
    if not verify_password(raw_password, password_hash):
        if rate_limit_enabled:
            limiter.record_event("password_fail", ip_hash)
        raise AppError(403, "INVALID_PASSWORD", "비밀번호가 일치하지 않습니다.")


async def update_post(
    db: AsyncSession,
    post_id: int,
    payload: PostUpdate,
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    rate_limit_enabled: bool,
) -> PostListItem:
    post = await db.get(Post, post_id)
    if post is None or post.status == "deleted":
        raise AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.")
    if post.status == "blinded":
        raise AppError(409, "POST_BLINDED", "블라인드 처리된 게시글은 수정할 수 없습니다.")

    _verify_password_with_limit(
        payload.password, post.password_hash, ip_hash, limiter, rate_limit_enabled
    )

    if payload.category is not None:
        post.category = payload.category
    if payload.title is not None:
        post.title = payload.title
    if payload.body is not None:
        post.body = payload.body
    post.updated_at = _utc_now()

    await db.commit()
    await db.refresh(post)
    return _to_post_list_item(post)


async def delete_post(
    db: AsyncSession,
    post_id: int,
    password: str,
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    rate_limit_enabled: bool,
) -> Dict[str, bool]:
    post = await db.get(Post, post_id)
    if post is None or post.status == "deleted":
        raise AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.")

    _verify_password_with_limit(
        password, post.password_hash, ip_hash, limiter, rate_limit_enabled
    )

    now = _utc_now()
    post.status = "deleted"
    post.deleted_at = now
    post.updated_at = now
    await db.commit()
    return {"deleted": True}


async def create_comment(
    db: AsyncSession,
    post_id: int,
    payload: CommentCreate,
    ip_hash: str,
) -> CommentOut:
    post = await db.get(Post, post_id)
    if post is None or post.status == "deleted":
        raise AppError(404, "POST_NOT_FOUND", "게시글을 찾을 수 없습니다.")
    if post.status == "blinded":
        raise AppError(409, "POST_BLINDED", "블라인드 처리된 게시글에는 댓글을 작성할 수 없습니다.")

    now = _utc_now()
    comment = Comment(
        post_id=post.id,
        nickname=payload.nickname or "익명",
        password_hash=hash_password(payload.password),
        body=payload.body,
        ip_hash=ip_hash,
        report_count=0,
        status="active",
        created_at=now,
        updated_at=now,
    )
    db.add(comment)
    post.comment_count += 1
    await db.commit()
    await db.refresh(comment)
    return _to_comment_out(comment)


async def update_comment(
    db: AsyncSession,
    comment_id: int,
    payload: CommentUpdate,
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    rate_limit_enabled: bool,
) -> CommentOut:
    comment = await db.get(Comment, comment_id)
    if comment is None or comment.status == "deleted":
        raise AppError(404, "COMMENT_NOT_FOUND", "댓글을 찾을 수 없습니다.")
    if comment.status == "blinded":
        raise AppError(409, "COMMENT_BLINDED", "블라인드 처리된 댓글은 수정할 수 없습니다.")

    _verify_password_with_limit(
        payload.password, comment.password_hash, ip_hash, limiter, rate_limit_enabled
    )

    comment.body = payload.body
    comment.updated_at = _utc_now()
    await db.commit()
    await db.refresh(comment)
    return _to_comment_out(comment)


async def delete_comment(
    db: AsyncSession,
    comment_id: int,
    password: str,
    ip_hash: str,
    limiter: SlidingWindowRateLimiter,
    rate_limit_enabled: bool,
) -> Dict[str, bool]:
    comment = await db.get(Comment, comment_id)
    if comment is None or comment.status == "deleted":
        raise AppError(404, "COMMENT_NOT_FOUND", "댓글을 찾을 수 없습니다.")

    _verify_password_with_limit(
        password, comment.password_hash, ip_hash, limiter, rate_limit_enabled
    )

    was_active = comment.status == "active"
    now = _utc_now()
    comment.status = "deleted"
    comment.deleted_at = now
    comment.updated_at = now

    if was_active:
        post = await db.get(Post, comment.post_id)
        if post is not None and post.comment_count > 0:
            post.comment_count -= 1

    await db.commit()
    return {"deleted": True}


async def report_target(
    db: AsyncSession,
    target_type: str,
    target_id: int,
    payload: ReportCreate,
    ip_hash: str,
    blind_threshold: int,
) -> Dict[str, bool]:
    if target_type == "post":
        target = await db.get(Post, target_id)
        if target is None or target.status == "deleted":
            raise AppError(404, "POST_NOT_FOUND", "신고할 게시글을 찾을 수 없습니다.")
    else:
        target = await db.get(Comment, target_id)
        if target is None or target.status == "deleted":
            raise AppError(404, "COMMENT_NOT_FOUND", "신고할 댓글을 찾을 수 없습니다.")

    report = Report(
        target_type=target_type,
        target_id=target_id,
        reason=payload.reason,
        detail=payload.detail,
        reporter_ip_hash=ip_hash,
        created_at=_utc_now(),
    )
    db.add(report)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise AppError(409, "ALREADY_REPORTED", "이미 신고한 대상입니다.")

    target.report_count += 1
    blinded_now = False
    if target.report_count >= blind_threshold and target.status == "active":
        target.status = "blinded"
        target.updated_at = _utc_now()
        blinded_now = True
        if target_type == "comment":
            post = await db.get(Post, target.post_id)
            if post is not None and post.comment_count > 0:
                post.comment_count -= 1

    await db.commit()
    return {"reported": True, "blinded": blinded_now or target.status == "blinded"}
