const express   = require("express");
const jwt       = require("jsonwebtoken");
const mongoose  = require("mongoose");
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

/* GET /api/history — last 50 prompts */
router.get("/", requireAuth, async (req, res) => {
  try {
    const logs = await PromptLog.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json(logs);
  } catch {
    res.status(500).json({ message: "Failed to fetch history." });
  }
});

/* GET /api/history/stats — aggregated dashboard stats */
router.get("/stats", requireAuth, async (req, res) => {
  try {
    const userId = mongoose.Types.ObjectId.createFromHexString(req.user.id);

    const [agg] = await PromptLog.aggregate([
      { $match: { userId } },
      {
        $group: {
          _id:             null,
          totalPrompts:    { $sum: 1 },
          totalTokensOrig: { $sum: "$tokensInOriginal" },
          totalTokensSaved:{ $sum: "$tokensSaved" },
          totalLatency:    { $sum: "$latencyMs" },
          cacheHits:       { $sum: { $cond: ["$cacheHit", 1, 0] } },
          exactHits:       { $sum: { $cond: [{ $eq: ["$cacheType", "exact"] },    1, 0] } },
          semanticHits:    { $sum: { $cond: [{ $eq: ["$cacheType", "semantic"] }, 1, 0] } },
          llama8bCount:    { $sum: { $cond: [{ $eq: ["$modelUsed", "llama3"] },   1, 0] } },
          llama70bCount:   { $sum: { $cond: [{ $eq: ["$modelUsed", "llama3:70b"]},1, 0] } },
        },
      },
    ]);

    if (!agg) return res.json({
      totalPrompts: 0, totalTokensOrig: 0, totalTokensSaved: 0,
      cacheHitRate: 0, avgLatencyMs: 0, exactHits: 0, semanticHits: 0,
      llama8bCount: 0, llama70bCount: 0, tokenReductionPct: 0,
    });

    res.json({
      totalPrompts:      agg.totalPrompts,
      totalTokensOrig:   agg.totalTokensOrig,
      totalTokensSaved:  agg.totalTokensSaved,
      cacheHitRate:      Math.round((agg.cacheHits / agg.totalPrompts) * 100),
      avgLatencyMs:      Math.round(agg.totalLatency / agg.totalPrompts),
      exactHits:         agg.exactHits,
      semanticHits:      agg.semanticHits,
      llama8bCount:      agg.llama8bCount,
      llama70bCount:     agg.llama70bCount,
      tokenReductionPct: agg.totalTokensOrig > 0
        ? Math.round((agg.totalTokensSaved / agg.totalTokensOrig) * 100)
        : 0,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch stats." });
  }
});

module.exports = router;