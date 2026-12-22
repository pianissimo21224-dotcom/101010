from typing import AsyncIterator

import httpx
import pytest_asyncio

from app.core.config import Settings
from app.main import create_app


def make_test_settings(**overrides) -> Settings:
    defaults = {
        "database_url": "sqlite+aiosqlite:///:memory:",
        "tour_api_service_key": "test-decoding-key+123=",
        "tour_api_key_encoded": False,
        "tour_api_daily_limit": 1000,
        "tour_api_soft_limit": 900,
        "ip_hash_secret": "test-secret-key",
        "report_blind_threshold": 3,
        "trust_proxy_headers": True,
        "rate_limit_enabled": False,
    }
    defaults.update(overrides)
    return Settings(_env_file=None, **defaults)


@pytest_asyncio.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    app = create_app(make_test_settings())
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            ac._app = app  # type: ignore[attr-defined]
            yield ac
