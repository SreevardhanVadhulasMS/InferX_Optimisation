# InferX — Local LLM Optimization Platform

Reduces LLM token costs by up to 65% through a 4-stage pipeline.

## Pipeline
1. **Exact Cache** (Redis) — hash match in ~3ms
2. **Semantic Cache** (Qdrant) — cosine similarity ≥ 0.92
3. **LLMLingua** — 65% prompt compression
4. **Smart Router** — 8B vs 70B model routing

## Stack
- Frontend: React + Vite
- Backend: Node.js + Express + MongoDB
- AI Engine: Python FastAPI + Ollama

## Setup
1. Copy `.env.example` to `.env` in each folder and fill in values
2. See full setup guide in `InferX_Setup_Guide.docx`

## Start
Open 7 terminals — see setup guide for commands.