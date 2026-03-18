"""
STAGE 2 — Semantic Cache (Qdrant)
===================================
How it works:
  - Prompt is embedded into a 384-dim vector via sentence-transformers
  - Qdrant searches for the nearest stored vector using cosine similarity
  - Score >= THRESHOLD (0.92) → semantically same question → return cached answer
  - Example: "What is a transformer?" ≈ "Explain transformer architecture"

Economics:
  - Each vector = ~1.5KB. 50,000 vectors = ~75MB total
  - Hit tracking: every cache hit updates last_hit + hit_count on the vector
  - Cold eviction: vectors not accessed in 7 days with 0 hits are deleted
  - Eviction runs on startup + automatically when collection hits 90% capacity
"""

import os, uuid, time
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance, VectorParams, PointStruct,
    SearchParams, Filter, FieldCondition, Range,
)

load_dotenv()

COLLECTION  = "inferx_semantic"
THRESHOLD   = float(os.getenv("SIMILARITY_THRESHOLD", 0.92))
QDRANT_URL  = os.getenv("QDRANT_URL", "http://localhost:6333")
MAX_VECTORS = int(os.getenv("QDRANT_MAX_VECTORS", 50000))
EVICT_DAYS  = int(os.getenv("QDRANT_EVICT_DAYS", 7))
EVICT_HITS  = int(os.getenv("QDRANT_EVICT_MIN_HITS", 1))

_encoder = None
_qdrant  = None


def _get_encoder():
    global _encoder
    if _encoder is None:
        print("[SemanticCache] Loading sentence-transformer model...")
        _encoder = SentenceTransformer("all-MiniLM-L6-v2")
        print("[SemanticCache] Model ready.")
    return _encoder


def _get_qdrant():
    global _qdrant
    if _qdrant is None:
        _qdrant = QdrantClient(url=QDRANT_URL)
        _ensure_collection(_qdrant)
    return _qdrant


def _ensure_collection(client):
    existing = [c.name for c in client.get_collections().collections]
    if COLLECTION not in existing:
        client.create_collection(
            collection_name=COLLECTION,
            vectors_config=VectorParams(size=384, distance=Distance.COSINE),
        )
        print(f"[SemanticCache] Created collection: {COLLECTION}")


def _embed(text: str) -> list[float]:
    return _get_encoder().encode(text).tolist()


def search_semantic(prompt: str) -> str | None:
    """
    Search for a semantically similar cached prompt.
    On hit: update last_hit and hit_count metadata.
    """
    try:
        vec     = _embed(prompt)
        client  = _get_qdrant()
        results = client.search(
            collection_name=COLLECTION,
            query_vector=vec,
            limit=1,
            with_payload=True,
            search_params=SearchParams(hnsw_ef=128),
        )

        if results and results[0].score >= THRESHOLD:
            hit     = results[0]
            payload = hit.payload or {}
            print(f"[SemanticCache] HIT — score: {hit.score:.4f} | hits: {payload.get('hit_count', 0) + 1}")

            # Update access metadata (non-blocking)
            try:
                client.set_payload(
                    collection_name=COLLECTION,
                    payload={
                        "last_hit":  int(time.time()),
                        "hit_count": payload.get("hit_count", 0) + 1,
                    },
                    points=[hit.id],
                )
            except Exception:
                pass  # metadata update failure is non-critical

            return payload.get("response")

        return None

    except Exception as e:
        print(f"[SemanticCache] Search error: {e}")
        return None


def store_semantic(prompt: str, response: str) -> None:
    """Embed and store prompt+response. Triggers eviction if near capacity."""
    try:
        vec    = _embed(prompt)
        client = _get_qdrant()
        now    = int(time.time())

        client.upsert(
            collection_name=COLLECTION,
            points=[PointStruct(
                id=str(uuid.uuid4()),
                vector=vec,
                payload={
                    "prompt":    prompt,
                    "response":  response,
                    "stored_at": now,
                    "last_hit":  now,
                    "hit_count": 0,
                },
            )],
        )
        print("[SemanticCache] Stored new vector.")
        _maybe_evict(client)

    except Exception as e:
        print(f"[SemanticCache] Store error: {e}")


def _maybe_evict(client) -> None:
    """Trigger cold eviction when collection reaches 90% of MAX_VECTORS."""
    try:
        count = client.get_collection(COLLECTION).points_count
        if count and count >= MAX_VECTORS * 0.9:
            print(f"[SemanticCache] At {count}/{MAX_VECTORS} — evicting cold vectors.")
            evict_cold_vectors(client)
    except Exception:
        pass


def evict_cold_vectors(client=None) -> None:
    """
    Delete vectors that haven't been accessed in EVICT_DAYS
    AND have fewer than EVICT_HITS total hits.
    These are cold/useless entries wasting memory.
    """
    if client is None:
        client = _get_qdrant()

    cutoff = int(time.time()) - (EVICT_DAYS * 86400)
    try:
        client.delete(
            collection_name=COLLECTION,
            points_selector=Filter(
                must=[
                    FieldCondition(key="last_hit",  range=Range(lt=cutoff)),
                    FieldCondition(key="hit_count", range=Range(lt=EVICT_HITS)),
                ]
            ),
        )
        print("[SemanticCache] Cold eviction complete.")
    except Exception as e:
        print(f"[SemanticCache] Eviction error: {e}")


def collection_count() -> int:
    try:
        return _get_qdrant().get_collection(COLLECTION).points_count or 0
    except Exception:
        return -1


def collection_stats() -> dict:
    try:
        info = _get_qdrant().get_collection(COLLECTION)
        return {
            "total_vectors":    info.points_count,
            "max_vectors":      MAX_VECTORS,
            "usage_pct":        round((info.points_count / MAX_VECTORS) * 100, 1),
            "evict_after_days": EVICT_DAYS,
        }
    except Exception:
        return {}


def flush_collection() -> None:
    try:
        client = _get_qdrant()
        client.delete_collection(COLLECTION)
        _ensure_collection(client)
        print("[SemanticCache] Flushed.")
    except Exception as e:
        print(f"[SemanticCache] Flush error: {e}")