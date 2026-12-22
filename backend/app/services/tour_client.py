import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import json
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode

import httpx
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import mask_service_key
from app.db.models import ApiUsageDaily, TourApiCache

KST = timezone(timedelta(hours=9))

OPERATION_TTL_SECONDS: Dict[str, int] = {
    "ldongCode2": 7 * 24 * 3600,
    "areaBasedList2": 6 * 3600,
    "searchKeyword2": 6 * 3600,
    "detailCommon2": 24 * 3600,
    "detailIntro2": 24 * 3600,
    "detailInfo2": 24 * 3600,
    "detailImage2": 24 * 3600,
}
DEFAULT_TTL_SECONDS = 6 * 3600


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def kst_today_str() -> str:
    return datetime.now(KST).strftime("%Y-%m-%d")


class TourApiClient:
    """Async TourAPI KorService2 client with SQLite TTL caching, singleflight, and daily quota guard."""

    def __init__(
        self,
        settings: Settings,
        session_factory: async_sessionmaker,
        http_client: httpx.AsyncClient,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self._http = http_client
        self._locks: Dict[str, asyncio.Lock] = {}
        self._db_write_lock = asyncio.Lock()

    def _get_lock(self, cache_key: str) -> asyncio.Lock:
        lock = self._locks.get(cache_key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[cache_key] = lock
        return lock

    @staticmethod
    def build_cache_key(operation: str, params: Dict[str, Any]) -> Tuple[str, str]:
        cleaned = {
            k: str(v).strip()
            for k, v in sorted(params.items())
            if v is not None and str(v).strip() != "" and k.lower() != "servicekey"
        }
        canonical = json.dumps(cleaned, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        digest = hashlib.sha256(f"{operation}:{canonical}".encode("utf-8")).hexdigest()
        return digest, canonical

    @staticmethod
    def _upsert_insert(db: AsyncSession, model):
        bind = db.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            return pg_insert(model)
        return sqlite_insert(model)

    async def _increment_usage(
        self,
        db: AsyncSession,
        usage_date: str,
        *,
        upstream_calls: int = 0,
        cache_hits: int = 0,
        stale_fallbacks: int = 0,
        error_calls: int = 0,
        now: Optional[datetime] = None,
    ) -> None:
        ts = now or _utc_now()
        stmt = (
            self._upsert_insert(db, ApiUsageDaily)
            .values(
                usage_date=usage_date,
                upstream_calls=upstream_calls,
                cache_hits=cache_hits,
                stale_fallbacks=stale_fallbacks,
                error_calls=error_calls,
                updated_at=ts,
            )
            .on_conflict_do_update(
                index_elements=[ApiUsageDaily.usage_date],
                set_={
                    "upstream_calls": ApiUsageDaily.upstream_calls + upstream_calls,
                    "cache_hits": ApiUsageDaily.cache_hits + cache_hits,
                    "stale_fallbacks": ApiUsageDaily.stale_fallbacks + stale_fallbacks,
                    "error_calls": ApiUsageDaily.error_calls + error_calls,
                    "updated_at": ts,
                },
            )
        )
        await db.execute(stmt)

    async def get_today_usage(self, db: AsyncSession) -> Dict[str, Any]:
        today = kst_today_str()
        usage = await db.get(ApiUsageDaily, today)
        upstream = usage.upstream_calls if usage else 0
        hits = usage.cache_hits if usage else 0
        stale = usage.stale_fallbacks if usage else 0
        errors = usage.error_calls if usage else 0
        return {
            "usageDate": today,
            "upstreamCalls": upstream,
            "cacheHits": hits,
            "staleFallbacks": stale,
            "errorCalls": errors,
            "dailyLimit": self._settings.tour_api_daily_limit,
            "softLimit": self._settings.tour_api_soft_limit,
            "remainingSoftBudget": max(0, self._settings.tour_api_soft_limit - upstream),
            "serviceKeyConfigured": bool(self._settings.tour_api_service_key.strip()),
        }

    async def get_cached_payload_only(
        self, operation: str, params: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        """Read cache without making an upstream call (useful for place snapshots in board posts)."""
        cache_key, _ = self.build_cache_key(operation, params)
        async with self._session_factory() as db:
            entry = await db.get(TourApiCache, cache_key)
            if entry is None:
                return None
            try:
                return json.loads(entry.payload_json)
            except json.JSONDecodeError:
                return None

    async def cleanup_old_cache(self, retention_days: int = 7) -> int:
        cutoff = _utc_now() - timedelta(days=retention_days)
        async with self._session_factory() as db:
            res = await db.execute(
                delete(TourApiCache).where(TourApiCache.expires_at < cutoff)
            )
            await db.commit()
            return int(res.rowcount or 0)

    async def call_operation(
        self, operation: str, extra_params: Optional[Dict[str, Any]] = None
    ) -> Tuple[Dict[str, Any], bool, bool]:
        """Returns (payload, cached, stale)."""
        params: Dict[str, Any] = {
            "MobileOS": self._settings.tour_api_mobile_os,
            "MobileApp": self._settings.tour_api_mobile_app,
            "_type": "json",
        }
        if extra_params:
            for k, v in extra_params.items():
                if v is not None and str(v).strip() != "":
                    params[k] = str(v).strip()

        cache_key, query_json = self.build_cache_key(operation, params)

        # Fast-path cache check before acquiring singleflight lock
        cached_hit = await self._try_read_fresh_cache(cache_key)
        if cached_hit is not None:
            return cached_hit, True, False

        lock = self._get_lock(cache_key)
        async with lock:
            # Double-check after waiting for concurrent in-flight fetch
            cached_hit = await self._try_read_fresh_cache(cache_key)
            if cached_hit is not None:
                return cached_hit, True, False

            return await self._fetch_with_guard_and_fallback(
                operation=operation,
                params=params,
                cache_key=cache_key,
                query_json=query_json,
            )

    async def _try_read_fresh_cache(self, cache_key: str) -> Optional[Dict[str, Any]]:
        now = _utc_now()
        async with self._db_write_lock:
            async with self._session_factory() as db:
                entry = await db.get(TourApiCache, cache_key)
                if entry is None or _as_utc(entry.expires_at) <= now:
                    return None
                entry.hit_count += 1
                entry.last_hit_at = now
                await self._increment_usage(db, kst_today_str(), cache_hits=1, now=now)
                await db.commit()
                return json.loads(entry.payload_json)

    async def _return_stale_or_raise(
        self,
        cache_key: str,
        error: AppError,
        record_upstream_error: bool = False,
    ) -> Tuple[Dict[str, Any], bool, bool]:
        now = _utc_now()
        async with self._db_write_lock:
            async with self._session_factory() as db:
                entry = await db.get(TourApiCache, cache_key)
                if entry is not None:
                    entry.hit_count += 1
                    entry.last_hit_at = now
                    await self._increment_usage(
                        db,
                        kst_today_str(),
                        stale_fallbacks=1,
                        error_calls=1 if record_upstream_error else 0,
                        now=now,
                    )
                    await db.commit()
                    return json.loads(entry.payload_json), True, True
                if record_upstream_error:
                    await self._increment_usage(db, kst_today_str(), error_calls=1, now=now)
                    await db.commit()
        raise error

    async def _fetch_with_guard_and_fallback(
        self,
        operation: str,
        params: Dict[str, Any],
        cache_key: str,
        query_json: str,
    ) -> Tuple[Dict[str, Any], bool, bool]:
        service_key = self._settings.tour_api_service_key.strip()
        if not service_key:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=503,
                    code="TOUR_API_KEY_NOT_CONFIGURED",
                    message=(
                        "서버 .env 파일에 TOUR_API_SERVICE_KEY가 설정되어 있지 않습니다. "
                        "공공데이터포털 Decoding 인증키를 입력한 뒤 서버를 재시작해 주세요."
                    ),
                ),
            )

        today = kst_today_str()
        async with self._db_write_lock:
            async with self._session_factory() as db:
                usage = await db.get(ApiUsageDaily, today)
                current_calls = usage.upstream_calls if usage else 0
        if current_calls >= self._settings.tour_api_soft_limit:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=503,
                    code="TOUR_API_QUOTA_GUARD",
                    message=(
                        "일일 TourAPI 안전 호출 예산에 도달해 신규 외부 요청을 일시 중단했습니다."
                    ),
                    details={
                        "upstreamCalls": current_calls,
                        "softLimit": self._settings.tour_api_soft_limit,
                    },
                ),
            )

        base_url = self._settings.tour_api_base_url.rstrip("/")
        endpoint_url = f"{base_url}/{operation}"

        try:
            if self._settings.tour_api_key_encoded:
                query_tail = urlencode(params)
                full_url = f"{endpoint_url}?serviceKey={service_key}&{query_tail}"
                response = await self._http.get(full_url)
            else:
                req_params = {"serviceKey": service_key, **params}
                response = await self._http.get(endpoint_url, params=req_params)
        except httpx.TimeoutException:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=504,
                    code="TOUR_API_TIMEOUT",
                    message="한국관광공사 TourAPI 응답 시간이 초과되었습니다.",
                ),
                record_upstream_error=True,
            )
        except httpx.HTTPError as exc:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=502,
                    code="TOUR_API_UPSTREAM_ERROR",
                    message="한국관광공사 TourAPI 호출 중 네트워크 오류가 발생했습니다.",
                    details={"reason": mask_service_key(str(exc))},
                ),
                record_upstream_error=True,
            )

        now = _utc_now()
        raw_text = response.text

        if response.status_code != 200:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=502,
                    code="TOUR_API_HTTP_ERROR",
                    message=f"TourAPI가 비정상 상태 코드({response.status_code})를 반환했습니다.",
                ),
                record_upstream_error=True,
            )

        if "SERVICE_KEY_IS_NOT_REGISTERED_ERROR" in raw_text:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=502,
                    code="TOUR_API_INVALID_KEY",
                    message=(
                        "TourAPI 인증키가 등록되지 않았거나 인코딩 설정이 맞지 않습니다 "
                        "(SERVICE_KEY_IS_NOT_REGISTERED_ERROR). Decoding 키 여부 및 승인 상태를 확인하세요."
                    ),
                ),
                record_upstream_error=True,
            )

        try:
            payload = response.json()
        except ValueError:
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=502,
                    code="TOUR_API_NON_JSON",
                    message="TourAPI가 JSON이 아닌 응답을 반환했습니다.",
                    details={"preview": mask_service_key(raw_text[:200])},
                ),
                record_upstream_error=True,
            )

        header = payload.get("response", {}).get("header", {}) if isinstance(payload, dict) else {}
        result_code = str(header.get("resultCode", ""))
        result_msg = str(header.get("resultMsg", ""))
        if result_code and result_code != "0000":
            return await self._return_stale_or_raise(
                cache_key,
                AppError(
                    status_code=502,
                    code="TOUR_API_RESULT_ERROR",
                    message=f"TourAPI 오류({result_code}): {result_msg}",
                ),
                record_upstream_error=True,
            )

        ttl = OPERATION_TTL_SECONDS.get(operation, DEFAULT_TTL_SECONDS)
        expires_at = now + timedelta(seconds=ttl)
        payload_text = json.dumps(payload, ensure_ascii=False)

        async with self._db_write_lock:
            async with self._session_factory() as db:
                cache_stmt = (
                    self._upsert_insert(db, TourApiCache)
                    .values(
                        cache_key=cache_key,
                        operation=operation,
                        query_params_json=query_json,
                        payload_json=payload_text,
                        status_code=response.status_code,
                        fetched_at=now,
                        expires_at=expires_at,
                        hit_count=0,
                        last_hit_at=None,
                    )
                    .on_conflict_do_update(
                        index_elements=[TourApiCache.cache_key],
                        set_={
                            "payload_json": payload_text,
                            "query_params_json": query_json,
                            "status_code": response.status_code,
                            "fetched_at": now,
                            "expires_at": expires_at,
                        },
                    )
                )
                await db.execute(cache_stmt)
                await self._increment_usage(db, kst_today_str(), upstream_calls=1, now=now)
                await db.commit()

        return payload, False, False
