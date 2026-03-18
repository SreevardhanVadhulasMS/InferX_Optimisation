"""
STAGE 1 — Exact Cache (Redis)
==============================
How it works:
  - Every prompt is SHA-256 hashed into a 64-char key
  - Before calling Llama, we check Redis for that exact key
  - HIT  → return stored response in ~3ms, zero Llama compute
  - MISS → continue to Stage 2

Economics:
  - Redis capped at 256MB via maxmemory config
  - Each entry expires after CACHE_TTL_SECONDS (default 24h)
  - When memory is full, LRU eviction removes least-used entries
  - Cost: ~500 bytes per entry → 256MB holds ~500,000 prompts
"""

import redis, os
from dotenv import load_dotenv

load_dotenv()

_client = None

def _get_client():
    global _client
    if _client is None:
        _client = redis.Redis.from_url(
            os.getenv("REDIS_URL", "redis://localhost:6379"),
            decode_responses=True,
            socket_connect_timeout=2,
        )
    return _client

TTL = int(os.getenv("CACHE_TTL_SECONDS", 86400))  # 24h default


def get_exact(prompt_hash: str) -> str | None:
    """Return cached response for this exact hash, or None."""
    try:
        return _get_client().get(f"inferx:exact:{prompt_hash}")
    except Exception as e:
        print(f"[ExactCache] Redis error: {e}")
        return None


def set_exact(prompt_hash: str, response: str) -> None:
    """Store response in Redis with TTL expiry."""
    try:
        _get_client().setex(f"inferx:exact:{prompt_hash}", TTL, response)
    except Exception as e:
        print(f"[ExactCache] Set error: {e}")


def cache_count() -> int:
    try:
        return len(_get_client().keys("inferx:exact:*"))
    except Exception:
        return -1


def flush_cache() -> None:
    try:
        keys = _get_client().keys("inferx:exact:*")
        if keys:
            _get_client().delete(*keys)
    except Exception as e:
        print(f"[ExactCache] Flush error: {e}")