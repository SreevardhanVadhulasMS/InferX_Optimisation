"""
STAGE 4 — Smart Router (Ollama)
=================================
How it works:
  - After compression, a complexity classifier scores the prompt
  - Simple/short prompts → Llama 3 8B  (fast, ~1-3s, low compute)
  - Complex/long prompts → Llama 3 70B (powerful, ~10-30s, high compute)

Routing rules:
  1. Word count > 120 → 70B
  2. Contains complexity keywords (analyze, implement, compare...) → 70B
  3. Everything else → 8B

Economics:
  - 70B uses ~8× more GPU memory and compute than 8B
  - Routing simple queries to 8B saves massive resources
  - Most conversational / factual prompts → 8B is sufficient
  - Only code, essays, deep analysis → actually needs 70B
"""

import os, requests
from dotenv import load_dotenv

load_dotenv()

OLLAMA_URL  = os.getenv("OLLAMA_URL",  "http://localhost:11434")
MODEL_FAST  = os.getenv("MODEL_FAST",  "llama3")      # 8B  — fast
MODEL_SMART = os.getenv("MODEL_SMART", "llama3:70b")  # 70B — powerful

COMPLEX_KEYWORDS = [
    "explain in detail", "compare", "analyse", "analyze",
    "pros and cons", "difference between", "why does", "how does",
    "step by step", "how would you", "write a", "design a",
    "implement", "algorithm", "architecture", "reasoning",
    "debate", "argue", "critique", "evaluate", "research",
    "dissertation", "thesis", "essay", "report",
    "code", "function", "class", "program", "script",
    "summarize", "summarise", "explain why", "what are the",
]


def _select_model(prompt: str) -> str:
    lowered    = prompt.lower()
    word_count = len(prompt.split())

    if word_count > 120:
        return MODEL_SMART

    for kw in COMPLEX_KEYWORDS:
        if kw in lowered:
            return MODEL_SMART

    return MODEL_FAST


def call_llama(prompt: str) -> tuple[str, str]:
    """
    Route prompt to the appropriate model and call Ollama.
    Returns (response_text, model_name_used).
    """
    model = _select_model(prompt)
    print(f"[Router] → {model} ({len(prompt.split())} words after compression)")

    try:
        res = requests.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model":  model,
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": 0.7,
                    "top_p":       0.9,
                    "num_predict": 1024,
                },
            },
            timeout=180,
        )
        res.raise_for_status()
        data     = res.json()
        response = data.get("response", "").strip()

        if not response:
            raise ValueError("Empty response from Ollama")

        return response, model

    except requests.exceptions.ConnectionError:
        raise RuntimeError(
            "Cannot connect to Ollama. Make sure it's running: open Ollama app or run `ollama serve`"
        )
    except requests.exceptions.Timeout:
        raise RuntimeError(
            "Ollama timed out. The model may still be loading — try again in 30 seconds."
        )
    except Exception as e:
        raise RuntimeError(f"Ollama error: {e}")