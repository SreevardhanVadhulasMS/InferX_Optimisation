const express   = require("express");
const axios     = require("axios");
const jwt       = require("jsonwebtoken");
const PromptLog = require("../models/PromptLog");

const router = express.Router();

function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer "))
    return res.status(401).json({ message: "Not authenticated." });
  try {
    req.user = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token." });
  }
}

/* POST /api/infer */
router.post("/", requireAuth, async (req, res) => {
  const { prompt } = req.body;
  if (!prompt?.trim())
    return res.status(400).json({ message: "Prompt is required." });

  try {
    const { data } = await axios.post(
      `${process.env.AI_ENGINE_URL}/infer`,
      { prompt: prompt.trim() },
      { timeout: 180000 }
    );

    // Save to MongoDB async — don't block response
    PromptLog.create({
      userId:             req.user.id,
      prompt:             prompt.trim(),
      response:           data.response,
      cacheHit:           data.cache_hit,
      cacheType:          data.cache_type,
      tokensInOriginal:   data.tokens_in_original,
      tokensInCompressed: data.tokens_in_compressed,
      tokensSaved:        data.tokens_saved,
      compressionRatio:   data.compression_ratio,
      modelUsed:          data.model_used,
      latencyMs:          data.latency_ms,
    }).catch(e => console.error("[Infer] Log error:", e.message));

    res.json(data);
  } catch (err) {
    const msg = err.response?.data?.detail || err.message || "AI engine error.";
    console.error("[Infer]", msg);
    res.status(500).json({ message: msg });
  }
});

/* GET /api/infer/stats */
router.get("/stats", requireAuth, async (req, res) => {
  try {
    const { data } = await axios.get(
      `${process.env.AI_ENGINE_URL}/cache/stats`,
      { timeout: 5000 }
    );
    res.json(data);
  } catch {
    res.status(500).json({ message: "Could not fetch cache stats." });
  }
});

module.exports = router;