from typing import AsyncIterator

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.rate_limit import SlidingWindowRateLimiter, ViewDebounceCache
from app.core.security import extract_client_ip, hash_ip
from app.services.tour_client import TourApiClient


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    session_factory = request.app.state.session_factory
    async with session_factory() as session:
        yield session


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_tour_client(request: Request) -> TourApiClient:
    return request.app.state.tour_client


def get_rate_limiter(request: Request) -> SlidingWindowRateLimiter:
    return request.app.state.rate_limiter


def get_view_cache(request: Request) -> ViewDebounceCache:
    return request.app.state.view_cache


def get_client_ip_hash(request: Request) -> str:
    settings: Settings = request.app.state.settings
    raw_ip = extract_client_ip(request, trust_proxy_headers=settings.trust_proxy_headers)
    return hash_ip(raw_ip, settings.ip_hash_secret)
