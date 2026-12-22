from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel

from app.schemas.common import Pagination


class CacheMeta(BaseModel):
    cached: bool
    stale: bool = False


class RegionItem(BaseModel):
    code: str
    name: str


class RegionListResponse(BaseModel):
    items: List[RegionItem]
    meta: CacheMeta


class PlaceSummary(BaseModel):
    contentId: str
    contentTypeId: str
    contentTypeName: str
    title: str
    address: str
    thumbnailUrl: Optional[str] = None
    imageUrl: Optional[str] = None
    tel: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    modifiedAt: Optional[str] = None
    postCount: int = 0


class PlaceListMeta(BaseModel):
    sourceOperation: str
    cached: bool
    stale: bool = False


class PlaceListResponse(BaseModel):
    items: List[PlaceSummary]
    pagination: Pagination
    meta: PlaceListMeta


class PlaceDetailCore(BaseModel):
    contentId: str
    contentTypeId: str
    contentTypeName: str
    title: str
    overview: str
    address: str
    zipcode: Optional[str] = None
    tel: Optional[str] = None
    homepageUrl: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    thumbnailUrl: Optional[str] = None
    imageUrl: Optional[str] = None


class IntroSummary(BaseModel):
    contact: Optional[str] = None
    closedDays: Optional[str] = None
    hours: Optional[str] = None
    parking: Optional[str] = None
    fee: Optional[str] = None


class IntroRawField(BaseModel):
    key: str
    label: str
    value: str


class IntroSection(BaseModel):
    summary: IntroSummary
    rawFields: List[IntroRawField]


class ExtraInfoItem(BaseModel):
    title: str
    content: str


class PlaceImageItem(BaseModel):
    url: str
    thumbUrl: Optional[str] = None
    caption: Optional[str] = None
    copyrightCode: Optional[str] = None


class RecentPostSummary(BaseModel):
    id: int
    category: str
    nickname: str
    title: str
    commentCount: int
    createdAt: datetime


class PlaceCommunitySection(BaseModel):
    postCount: int
    recentPosts: List[RecentPostSummary]


class PlaceDetailMeta(BaseModel):
    cachedParts: List[str]
    staleParts: List[str] = []
    partialWarnings: List[str] = []


class PlaceDetailResponse(BaseModel):
    place: PlaceDetailCore
    intro: IntroSection
    extraInfos: List[ExtraInfoItem]
    images: List[PlaceImageItem]
    community: PlaceCommunitySection
    meta: PlaceDetailMeta
