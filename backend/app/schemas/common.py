from typing import Any, Dict, List, Optional

from pydantic import BaseModel

CONTENT_TYPE_MAP: Dict[str, str] = {
    "12": "관광지",
    "14": "문화시설",
    "15": "축제공연행사",
    "25": "여행코스",
    "28": "레포츠",
    "32": "숙박",
    "38": "쇼핑",
    "39": "음식점",
}

BOARD_CATEGORIES: List[Dict[str, str]] = [
    {"id": "free", "label": "자유"},
    {"id": "review", "label": "방문 후기"},
    {"id": "qna", "label": "질문"},
]

REPORT_REASONS: List[Dict[str, str]] = [
    {"id": "spam", "label": "스팸 / 홍보"},
    {"id": "abuse", "label": "욕설 / 비방"},
    {"id": "privacy", "label": "개인정보 노출"},
    {"id": "misleading", "label": "허위 정보"},
    {"id": "other", "label": "기타"},
]


class Pagination(BaseModel):
    page: int
    size: int
    totalCount: int
    totalPages: int


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Optional[Any] = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
