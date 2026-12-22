from collections import defaultdict, deque
import math
import time
from typing import Deque, Dict, Sequence, Tuple

from app.core.errors import AppError


class SlidingWindowRateLimiter:
    """In-memory sliding-window rate limiter keyed by bucket and ip_hash."""

    def __init__(self) -> None:
        self._events: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)

    def clear(self) -> None:
        self._events.clear()

    def check_and_record(
        self,
        bucket: str,
        key: str,
        limits: Sequence[Tuple[int, int]],
        now: float = 0.0,
    ) -> None:
        """Verify all (max_requests, window_seconds) rules and record one event."""
        ts = now if now > 0 else time.monotonic()
        max_window = max(window for _, window in limits)
        q = self._events[(bucket, key)]
        cutoff_max = ts - max_window
        while q and q[0] <= cutoff_max:
            q.popleft()

        for max_requests, window_seconds in limits:
            cutoff = ts - window_seconds
            count_in_window = sum(1 for t in q if t > cutoff)
            if count_in_window >= max_requests:
                oldest_in_window = next((t for t in q if t > cutoff), ts)
                retry_after = max(1, int(math.ceil(window_seconds - (ts - oldest_in_window))))
                raise AppError(
                    status_code=429,
                    code="RATE_LIMIT_EXCEEDED",
                    message=f"요청이 너무 많습니다. {retry_after}초 후 다시 시도해 주세요.",
                    details={"retryAfter": retry_after, "bucket": bucket},
                    headers={"Retry-After": str(retry_after)},
                )

        q.append(ts)

    def check_only(
        self,
        bucket: str,
        key: str,
        max_events: int,
        window_seconds: int,
        now: float = 0.0,
    ) -> None:
        """Check whether failure events already reached threshold without recording."""
        ts = now if now > 0 else time.monotonic()
        q = self._events[(bucket, key)]
        cutoff = ts - window_seconds
        while q and q[0] <= cutoff:
            q.popleft()
        if len(q) >= max_events:
            retry_after = max(1, int(math.ceil(window_seconds - (ts - q[0]))))
            raise AppError(
                status_code=429,
                code="TOO_MANY_PASSWORD_ATTEMPTS",
                message=f"비밀번호 시도 횟수가 초과되었습니다. {retry_after}초 후 다시 시도해 주세요.",
                details={"retryAfter": retry_after},
                headers={"Retry-After": str(retry_after)},
            )

    def record_event(self, bucket: str, key: str, now: float = 0.0) -> None:
        ts = now if now > 0 else time.monotonic()
        self._events[(bucket, key)].append(ts)


class ViewDebounceCache:
    """Prevents rapid view_count inflation from the same ip_hash within TTL."""

    def __init__(self, ttl_seconds: int = 600) -> None:
        self._ttl = ttl_seconds
        self._seen: Dict[Tuple[int, str], float] = {}

    def clear(self) -> None:
        self._seen.clear()

    def should_increment(self, post_id: int, ip_hash: str, now: float = 0.0) -> bool:
        ts = now if now > 0 else time.monotonic()
        # Occasional cleanup if map grows large
        if len(self._seen) > 4096:
            expired = [k for k, v in self._seen.items() if ts - v >= self._ttl]
            for k in expired:
                self._seen.pop(k, None)

        key = (post_id, ip_hash)
        last_ts = self._seen.get(key)
        if last_ts is not None and (ts - last_ts) < self._ttl:
            return False
        self._seen[key] = ts
        return True
