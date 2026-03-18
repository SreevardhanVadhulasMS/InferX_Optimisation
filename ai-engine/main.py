"""
InferX AI Engine — FastAPI
============================
4-stage pipeline per request:

  1. Exact Cache   → Redis hash lookup        (~3ms on hit)
  2. Semantic Cache → Qdrant cosine search    (~8ms on hit)
  3. Compression   → LLMLingua 65% reduction  (~300ms)
  4. Smart Routing → 8B vs 70B via Ollama     (1-30s)

Every response includes full metadata so the frontend
can show the live comparison panel (with vs without InferX).
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from contextlib import asynccontextmanager
from pipeline.exact_cache import get_exact, set_exact, cache_count, flush_cache
from pipeline.semantic_cache import (
    search_semantic, store_semantic,
    collection_count, collection_stats,
    evict_cold_vectors, flush_collection,
)
from pipeline.compressor import compress_prompt
from pipeline.router import call_llama
import hashlib, time, os
from dotenv import load_dotenv

load_dotenv()


# ── Run cold eviction on startup ────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[InferX] Starting up — running cold eviction...")
    try:
        evict_cold_vectors()
    except Exception as e:
        print(f"[InferX] Eviction skipped: {e}")
    yield
    print("[InferX] Shutting down.")


app = FastAPI(title="InferX AI Engine", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Schemas ──────────────────────────────────────────────────────

class InferRequest(BaseModel):
    prompt: str


class InferResponse(BaseModel):
    response:             str
    cache_hit:            bool
    cache_type:           str | None    # "exact" | "semantic" | None
    tokens_in_original:   int
    tokens_in_compressed: int
    tokens_saved:         int
    compression_ratio:    float
    model_used:           str | None
    latency_ms:           int


def token_count(text: str) -> int:
    # Rough estimate: 1 token ≈ 4 chars
    return max(1, len(text) // 4)


# ── Main inference endpoint ──────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "message": "InferX AI Engine is running"}


@app.post("/infer", response_model=InferResponse)
async def infer(req: InferRequest):
    prompt = req.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")

    start       = time.time()
    tokens_orig = token_count(prompt)
    phash       = hashlib.sha256(prompt.encode()).hexdigest()

    # ════════════════════════════════════════
    # STAGE 1 — Exact Cache (Redis)
    # ════════════════════════════════════════
    cached = get_exact(phash)
    if cached:
        print(f"[Pipeline] EXACT CACHE HIT — {int((time.time()-start)*1000)}ms")
        return InferResponse(
            response             = cached,
            cache_hit            = True,
            cache_type           = "exact",
            tokens_in_original   = tokens_orig,
            tokens_in_compressed = 0,
            tokens_saved         = tokens_orig,
            compression_ratio    = 0.0,
            model_used           = None,
            latency_ms           = int((time.time() - start) * 1000),
        )

    # ════════════════════════════════════════
    # STAGE 2 — Semantic Cache (Qdrant)
    # ════════════════════════════════════════
    sem_result = search_semantic(prompt)
    if sem_result:
        print(f"[Pipeline] SEMANTIC CACHE HIT — {int((time.time()-start)*1000)}ms")
        return InferResponse(
            response             = sem_result,
            cache_hit            = True,
            cache_type           = "semantic",
            tokens_in_original   = tokens_orig,
            tokens_in_compressed = 0,
            tokens_saved         = tokens_orig,
            compression_ratio    = 0.0,
            model_used           = None,
            latency_ms           = int((time.time() - start) * 1000),
        )

    # ════════════════════════════════════════
    # STAGE 3 — LLMLingua Compression
    # ════════════════════════════════════════
    compressed, compression_ratio = compress_prompt(prompt)
    tokens_compressed = token_count(compressed)
    tokens_saved      = max(0, tokens_orig - tokens_compressed)

    # ════════════════════════════════════════
    # STAGE 4 — Smart Routing + Llama Call
    # ════════════════════════════════════════
    try:
        response_text, model_used = call_llama(compressed)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    # Store in both caches for future hits
    set_exact(phash, response_text)
    store_semantic(prompt, response_text)

    latency = int((time.time() - start) * 1000)
    print(f"[Pipeline] FULL PIPELINE — {latency}ms | model: {model_used} | saved: {tokens_saved} tokens")

    return InferResponse(
        response             = response_text,
        cache_hit            = False,
        cache_type           = None,
        tokens_in_original   = tokens_orig,
        tokens_in_compressed = tokens_compressed,
        tokens_saved         = tokens_saved,
        compression_ratio    = round(compression_ratio, 2),
        model_used           = model_used,
        latency_ms           = latency,
    )


# ── Cache management endpoints ───────────────────────────────────

@app.get("/cache/stats")
def cache_stats():
    qdrant = collection_stats()
    return {
        "redis": {
            "keys":      cache_count(),
            "ttl_hours": int(os.getenv("CACHE_TTL_SECONDS", 86400)) // 3600,
            "policy":    "LRU — evicts least-recently-used when memory full",
        },
        "qdrant": {
            "vectors":          qdrant.get("total_vectors", 0),
            "max_vectors":      qdrant.get("max_vectors", 50000),
            "usage_pct":        qdrant.get("usage_pct", 0),
            "evict_after_days": qdrant.get("evict_after_days", 7),
            "policy":           "Cold eviction — removes vectors not accessed in N days with 0 hits",
        },
    }


@app.delete("/cache/flush")
def cache_flush():
    flush_cache()
    flush_collection()
    return {"flushed": True}


@app.post("/cache/evict")
def run_eviction():
    evict_cold_vectors()
    return {"evicted": True, "vectors_remaining": collection_count()}