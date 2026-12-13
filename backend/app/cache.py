from __future__ import annotations

import hashlib
import json
import threading
import time
from collections import OrderedDict
from typing import Any

from app.config import get_settings


class HybridRedisCache:
    """Production Redis cache with automatic thread-safe LRU+TTL memory fallback & hit-rate tracking."""

    def __init__(self, max_memory_entries: int = 2048) -> None:
        self._settings = get_settings()
        self._max_entries = max_memory_entries
        self._mem: OrderedDict[str, tuple[float, str]] = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0
        self._redis_client = None
        self._redis_ok: bool | None = None
        self._last_probe = 0.0

    def _get_redis(self):
        now = time.monotonic()
        if self._redis_ok is False and (now - self._last_probe) < 30.0:
            return None
        if self._redis_client is not None and self._redis_ok:
            return self._redis_client
        self._last_probe = now
        try:
            import redis

            client = redis.Redis.from_url(
                self._settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=0.4,
                socket_timeout=0.5,
            )
            client.ping()
            self._redis_client = client
            self._redis_ok = True
            return client
        except Exception:
            self._redis_ok = False
            self._redis_client = None
            return None

    @staticmethod
    def make_key(namespace: str, tenant_id: str, payload: Any) -> str:
        serialized = json.dumps(payload, sort_keys=True, default=str)
        digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:32]
        return f"askit:{namespace}:{tenant_id}:{digest}"

    def get(self, key: str) -> Any | None:
        r = self._get_redis()
        if r is not None:
            try:
                raw = r.get(key)
                if raw is not None:
                    self.hits += 1
                    return json.loads(raw)
                self.misses += 1
                return None
            except Exception:
                self._redis_ok = False

        now = time.monotonic()
        with self._lock:
            entry = self._mem.get(key)
            if entry is None:
                self.misses += 1
                return None
            exp, raw = entry
            if now > exp:
                self._mem.pop(key, None)
                self.misses += 1
                return None
            self._mem.move_to_end(key)
            self.hits += 1
            return json.loads(raw)

    def set(self, key: str, value: Any, ttl_seconds: int | None = None) -> None:
        ttl = ttl_seconds or self._settings.cache_ttl_seconds
        raw = json.dumps(value, default=str)
        r = self._get_redis()
        if r is not None:
            try:
                r.setex(key, ttl, raw)
                return
            except Exception:
                self._redis_ok = False

        exp = time.monotonic() + ttl
        with self._lock:
            self._mem[key] = (exp, raw)
            self._mem.move_to_end(key)
            while len(self._mem) > self._max_entries:
                self._mem.popitem(last=False)

    def invalidate_tenant(self, tenant_id: str) -> None:
        r = self._get_redis()
        if r is not None:
            try:
                for k in r.scan_iter(match=f"askit:*:{tenant_id}:*", count=200):
                    r.delete(k)
            except Exception:
                pass
        needle = f":{tenant_id}:"
        with self._lock:
            to_del = [k for k in self._mem if needle in k]
            for k in to_del:
                self._mem.pop(k, None)

    def stats(self) -> dict[str, Any]:
        r = self._get_redis()
        total = self.hits + self.misses
        return {
            "backend": "redis" if r is not None else "in_memory_lru_fallback",
            "redis_connected": r is not None,
            "hits": self.hits,
            "misses": self.misses,
            "hit_rate": round(self.hits / total, 4) if total > 0 else 0.0,
            "cached_keys": len(self._mem) if r is None else int(r.dbsize() or 0),
        }


cache = HybridRedisCache()
