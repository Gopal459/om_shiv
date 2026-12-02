from __future__ import annotations

import json
import logging
import time
from typing import Any, Dict, List, Optional, Tuple

from redis.asyncio import ConnectionPool, Redis

from app.core.config import settings

logger = logging.getLogger(__name__)

_pool: Optional[ConnectionPool] = None
_redis: Optional[Redis] = None
_redis_disabled_until: float = 0.0

# Bounded in-memory fallback when Redis is unavailable (e.g. local dev without Redis server)
_MEM_CACHE: Dict[str, Tuple[float, str]] = {}
_MEM_CACHE_MAX = 2000
_MEM_RATE: Dict[str, List[float]] = {}


def _get_redis() -> Optional[Redis]:
    global _pool, _redis, _redis_disabled_until
    if time.monotonic() < _redis_disabled_until:
        return None
    if _redis is None:
        try:
            _pool = ConnectionPool.from_url(
                settings.REDIS_URL,
                max_connections=50,
                socket_connect_timeout=0.35,
                socket_timeout=0.5,
                decode_responses=True,
            )
            _redis = Redis(connection_pool=_pool)
        except Exception as exc:
            logger.warning("Redis pool init failed, using in-memory fallback: %s", exc)
            _redis_disabled_until = time.monotonic() + 30.0
            return None
    return _redis


def _mark_redis_down(exc: Exception) -> None:
    global _redis_disabled_until
    logger.debug("Redis unavailable (%s); using in-memory cache for 30s.", exc)
    _redis_disabled_until = time.monotonic() + 30.0


async def cache_get_json(key: str) -> Optional[Any]:
    client = _get_redis()
    if client is not None:
        try:
            raw = await client.get(key)
            if raw is not None:
                return json.loads(raw)
        except Exception as exc:
            _mark_redis_down(exc)

    item = _MEM_CACHE.get(key)
    if not item:
        return None
    exp, raw = item
    if time.monotonic() > exp:
        _MEM_CACHE.pop(key, None)
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


async def cache_set_json(key: str, value: Any, ttl_seconds: int = 120) -> None:
    payload = json.dumps(value, default=str)
    client = _get_redis()
    if client is not None:
        try:
            await client.set(key, payload, ex=ttl_seconds)
            return
        except Exception as exc:
            _mark_redis_down(exc)

    if len(_MEM_CACHE) >= _MEM_CACHE_MAX:
        # Evict oldest 10%
        for k in list(_MEM_CACHE.keys())[: max(1, _MEM_CACHE_MAX // 10)]:
            _MEM_CACHE.pop(k, None)
    _MEM_CACHE[key] = (time.monotonic() + ttl_seconds, payload)


async def cache_delete_prefix(prefix: str) -> None:
    for k in [k for k in _MEM_CACHE if k.startswith(prefix)]:
        _MEM_CACHE.pop(k, None)

    client = _get_redis()
    if client is not None:
        try:
            keys = [k async for k in client.scan_iter(match=f"{prefix}*", count=200)]
            if keys:
                await client.delete(*keys)
        except Exception as exc:
            _mark_redis_down(exc)


async def check_rate_limit(bucket_key: str, limit: int, window_sec: int) -> bool:
    """Distributed sliding-counter rate limit via Redis INCR+EXPIRE, with local fallback."""
    client = _get_redis()
    if client is not None:
        try:
            pipe = client.pipeline()
            pipe.incr(bucket_key)
            pipe.expire(bucket_key, window_sec, nx=True)
            count, _ = await pipe.execute()
            return int(count) <= limit
        except Exception as exc:
            _mark_redis_down(exc)

    now = time.monotonic()
    bucket = [t for t in _MEM_RATE.get(bucket_key, []) if now - t < window_sec]
    if len(bucket) >= limit:
        _MEM_RATE[bucket_key] = bucket
        return False
    bucket.append(now)
    _MEM_RATE[bucket_key] = bucket
    return True


async def close_redis() -> None:
    global _pool, _redis
    if _redis is not None:
        try:
            await _redis.aclose()
        except Exception:
            pass
        _redis = None
    if _pool is not None:
        try:
            await _pool.disconnect()
        except Exception:
            pass
        _pool = None
