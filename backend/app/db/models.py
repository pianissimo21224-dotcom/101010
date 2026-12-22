from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

BigIntPK = BigInteger().with_variant(Integer, "sqlite")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Post(Base):
    __tablename__ = "posts"
    __table_args__ = (
        CheckConstraint("category IN ('free', 'review', 'qna')", name="ck_posts_category"),
        CheckConstraint("length(trim(title)) >= 2", name="ck_posts_title_len"),
        CheckConstraint("length(trim(body)) >= 5", name="ck_posts_body_len"),
        CheckConstraint("view_count >= 0", name="ck_posts_view_count"),
        CheckConstraint("comment_count >= 0", name="ck_posts_comment_count"),
        CheckConstraint("report_count >= 0", name="ck_posts_report_count"),
        CheckConstraint("status IN ('active', 'blinded', 'deleted')", name="ck_posts_status"),
        Index("idx_posts_status_created", "status", "created_at", "id"),
        Index("idx_posts_cat_status_created", "category", "status", "created_at"),
        Index(
            "idx_posts_content_status_created",
            "content_id",
            "status",
            "created_at",
            sqlite_where=text("content_id IS NOT NULL"),
            postgresql_where=text("content_id IS NOT NULL"),
        ),
        Index("idx_posts_status_views", "status", "view_count", "id"),
        Index("idx_posts_status_comments", "status", "comment_count", "id"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    content_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    content_type_id: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    place_title: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    place_addr: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    nickname: Mapped[str] = mapped_column(String(20), nullable=False, default="익명")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(100), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    view_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    comment_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    comments = relationship("Comment", back_populates="post", cascade="all, delete-orphan")


class Comment(Base):
    __tablename__ = "comments"
    __table_args__ = (
        CheckConstraint("length(trim(body)) >= 1", name="ck_comments_body_len"),
        CheckConstraint("report_count >= 0", name="ck_comments_report_count"),
        CheckConstraint("status IN ('active', 'blinded', 'deleted')", name="ck_comments_status"),
        Index("idx_comments_post_created", "post_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    post_id: Mapped[int] = mapped_column(
        BigIntPK, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False
    )
    nickname: Mapped[str] = mapped_column(String(20), nullable=False, default="익명")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    post = relationship("Post", back_populates="comments")


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint("target_type IN ('post', 'comment')", name="ck_reports_target_type"),
        CheckConstraint("target_id > 0", name="ck_reports_target_id"),
        CheckConstraint(
            "reason IN ('spam', 'abuse', 'privacy', 'misleading', 'other')",
            name="ck_reports_reason",
        ),
        UniqueConstraint(
            "target_type", "target_id", "reporter_ip_hash", name="uq_reports_target_reporter"
        ),
        Index("idx_reports_target_created", "target_type", "target_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    target_type: Mapped[str] = mapped_column(String(16), nullable=False)
    target_id: Mapped[int] = mapped_column(BigIntPK, nullable=False)
    reason: Mapped[str] = mapped_column(String(24), nullable=False)
    detail: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    reporter_ip_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class TourApiCache(Base):
    __tablename__ = "tour_api_cache"
    __table_args__ = (
        CheckConstraint("hit_count >= 0", name="ck_tour_cache_hit_count"),
        Index("idx_tour_cache_expires", "expires_at"),
        Index("idx_tour_cache_op_expires", "operation", "expires_at"),
    )

    cache_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    operation: Mapped[str] = mapped_column(String(40), nullable=False)
    query_params_json: Mapped[str] = mapped_column(Text, nullable=False)
    payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    status_code: Mapped[int] = mapped_column(Integer, nullable=False, default=200)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    hit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_hit_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class ApiUsageDaily(Base):
    __tablename__ = "api_usage_daily"
    __table_args__ = (
        CheckConstraint("upstream_calls >= 0", name="ck_usage_upstream"),
        CheckConstraint("cache_hits >= 0", name="ck_usage_cache_hits"),
        CheckConstraint("stale_fallbacks >= 0", name="ck_usage_stale"),
        CheckConstraint("error_calls >= 0", name="ck_usage_errors"),
    )

    usage_date: Mapped[str] = mapped_column(String(10), primary_key=True)
    upstream_calls: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cache_hits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    stale_fallbacks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_calls: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
