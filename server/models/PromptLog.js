const mongoose = require("mongoose");

const promptLogSchema = new mongoose.Schema(
  {
    userId:             { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    prompt:             { type: String, required: true },
    response:           { type: String, required: true },
    cacheHit:           { type: Boolean, default: false },
    cacheType:          { type: String, enum: ["exact", "semantic", null], default: null },
    tokensInOriginal:   { type: Number, default: 0 },
    tokensInCompressed: { type: Number, default: 0 },
    tokensSaved:        { type: Number, default: 0 },
    compressionRatio:   { type: Number, default: 1.0 },
    modelUsed:          { type: String, default: null },
    latencyMs:          { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PromptLog", promptLogSchema);