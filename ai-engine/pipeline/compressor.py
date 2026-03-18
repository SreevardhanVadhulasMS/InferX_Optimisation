"""
STAGE 3 — Prompt Compression (LLMLingua)
==========================================
How it works:
  - Only runs when both caches miss (novel prompt)
  - LLMLingua scores every token by how much it contributes to meaning
  - Filler words, repeated context, redundant phrasing → removed
  - Target: retain 35% of tokens → avg 65% reduction
  - Example: 2,800 token prompt → ~980 tokens sent to Llama
  - Llama never sees the full prompt — it sees the compressed version
  - Output quality is preserved because meaning is preserved

Economics:
  - Compression happens on CPU, takes ~200-400ms
  - Saves: (tokens_original - tokens_compressed) × cost_per_token
  - For 70B model: every token saved = significant GPU time saved
  - Short prompts (<20 words) are skipped — not worth compressing
"""

import os
from dotenv import load_dotenv

load_dotenv()

COMPRESSION_RATIO = float(os.getenv("COMPRESSION_RATIO", 0.35))

_compressor = None


def _get_compressor():
    global _compressor
    if _compressor is None:
        try:
            from llmlingua import PromptCompressor
            print("[Compressor] Loading LLMLingua model...")
            _compressor = PromptCompressor(
                model_name="microsoft/llmlingua-2-bert-base-multilingual-cased-meetingbank",
                use_llmlingua2=True,
                device_map="cpu",
            )
            print("[Compressor] LLMLingua ready.")
        except Exception as e:
            print(f"[Compressor] Failed to load LLMLingua: {e}")
            print("[Compressor] Compression disabled — prompts sent uncompressed.")
            _compressor = None
    return _compressor


def compress_prompt(prompt: str) -> tuple[str, float]:
    """
    Compress the prompt using LLMLingua.

    Returns:
        (compressed_text, compression_ratio)
        ratio = compressed_tokens / original_tokens
        ratio of 0.35 means 65% of tokens were removed

    Falls back to original prompt if LLMLingua unavailable.
    """
    word_count = len(prompt.split())

    # Skip compression for short prompts — overhead not worth it
    if word_count < 20:
        return prompt, 1.0

    compressor = _get_compressor()
    if compressor is None:
        return prompt, 1.0

    try:
        result = compressor.compress_prompt(
            prompt,
            rate=COMPRESSION_RATIO,
            force_tokens=["\n", ".", "?", "!"],  # never remove sentence boundaries
        )
        compressed = result["compressed_prompt"]

        original_tokens   = len(prompt.split())
        compressed_tokens = len(compressed.split())
        actual_ratio      = compressed_tokens / original_tokens if original_tokens > 0 else 1.0

        print(f"[Compressor] {original_tokens} → {compressed_tokens} tokens ({actual_ratio:.2f} ratio, {round((1-actual_ratio)*100)}% removed)")
        return compressed, actual_ratio

    except Exception as e:
        print(f"[Compressor] Compression error: {e} — using original.")
        return prompt, 1.0