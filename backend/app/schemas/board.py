from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import Pagination

CategoryLiteral = Literal["free", "review", "qna"]
ReportReasonLiteral = Literal["spam", "abuse", "privacy", "misleading", "other"]


def _clean_text(value: str) -> str:
    # Remove ASCII control characters except tab and newline
    cleaned = "".join(ch for ch in value if ch in ("\n", "\t") or ord(ch) >= 32)
    return cleaned.strip()


class PostCreate(BaseModel):
    category: CategoryLiteral = "free"
    nickname: Optional[str] = Field(default=None, max_length=20)
    password: str = Field(..., min_length=4, max_length=32)
    title: str = Field(..., min_length=2, max_length=100)
    body: str = Field(..., min_length=5, max_length=5000)
    contentId: Optional[str] = Field(default=None, max_length=32)
    contentTypeId: Optional[str] = Field(default=None, max_length=8)
    placeTitle: Optional[str] = Field(default=None, max_length=120)
    placeAddr: Optional[str] = Field(default=None, max_length=255)

    @field_validator("nickname")
    @classmethod
    def normalize_nickname(cls, v: Optional[str]) -> str:
        if not v:
            return "익명"
        cleaned = _clean_text(v)
        return cleaned if cleaned else "익명"

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = _clean_text(v)
        if len(cleaned) < 2:
            raise ValueError("제목은 공백 제외 2자 이상이어야 합니다.")
        return cleaned

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: str) -> str:
        cleaned = _clean_text(v)
        if len(cleaned) < 5:
            raise ValueError("본문은 공백 제외 5자 이상이어야 합니다.")
        return cleaned

    @field_validator("contentId")
    @classmethod
    def validate_content_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not cleaned.isdigit():
            raise ValueError("contentId는 숫자 형식이어야 합니다.")
        return cleaned

    @field_validator("contentTypeId", "placeTitle", "placeAddr")
    @classmethod
    def normalize_optional_str(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _clean_text(v)
        return cleaned if cleaned else None


class PostUpdate(BaseModel):
    password: str = Field(..., min_length=4, max_length=32)
    category: Optional[CategoryLiteral] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=100)
    body: Optional[str] = Field(default=None, min_length=5, max_length=5000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _clean_text(v)
        if len(cleaned) < 2:
            raise ValueError("제목은 공백 제외 2자 이상이어야 합니다.")
        return cleaned

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _clean_text(v)
        if len(cleaned) < 5:
            raise ValueError("본문은 공백 제외 5자 이상이어야 합니다.")
        return cleaned


class PasswordConfirm(BaseModel):
    password: str = Field(..., min_length=4, max_length=32)


class PostPlaceRef(BaseModel):
    contentId: str
    contentTypeId: Optional[str] = None
    placeTitle: Optional[str] = None
    placeAddr: Optional[str] = None


class PostListItem(BaseModel):
    id: int
    category: str
    nickname: str
    title: str
    place: Optional[PostPlaceRef] = None
    viewCount: int
    commentCount: int
    createdAt: datetime
    updatedAt: datetime


class PostListResponse(BaseModel):
    items: List[PostListItem]
    pagination: Pagination


class CommentCreate(BaseModel):
    nickname: Optional[str] = Field(default=None, max_length=20)
    password: str = Field(..., min_length=4, max_length=32)
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("nickname")
    @classmethod
    def normalize_nickname(cls, v: Optional[str]) -> str:
        if not v:
            return "익명"
        cleaned = _clean_text(v)
        return cleaned if cleaned else "익명"

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: str) -> str:
        cleaned = _clean_text(v)
        if len(cleaned) < 1:
            raise ValueError("댓글 내용은 1자 이상이어야 합니다.")
        return cleaned


class CommentUpdate(BaseModel):
    password: str = Field(..., min_length=4, max_length=32)
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: str) -> str:
        cleaned = _clean_text(v)
        if len(cleaned) < 1:
            raise ValueError("댓글 내용은 1자 이상이어야 합니다.")
        return cleaned


class CommentOut(BaseModel):
    id: int
    postId: int
    nickname: str
    body: str
    status: str
    createdAt: datetime
    updatedAt: datetime


class PostDetailResponse(BaseModel):
    id: int
    category: str
    nickname: str
    title: str
    body: str
    status: str
    isBlinded: bool
    place: Optional[PostPlaceRef] = None
    viewCount: int
    commentCount: int
    createdAt: datetime
    updatedAt: datetime
    comments: List[CommentOut]


class ReportCreate(BaseModel):
    reason: ReportReasonLiteral
    detail: Optional[str] = Field(default=None, max_length=300)

    @field_validator("detail")
    @classmethod
    def normalize_detail(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _clean_text(v)
        return cleaned if cleaned else None


class ReportResponse(BaseModel):
    reported: bool
    blinded: bool


class DeleteResponse(BaseModel):
    deleted: bool
