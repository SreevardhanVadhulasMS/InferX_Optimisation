const express   = require("express");
const mongoose  = require("mongoose");
const cors      = require("cors");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const authRoutes    = require("./routes/auth");
const inferRoutes   = require("./routes/infer");
const historyRoutes = require("./routes/history");

const app  = express();
const PORT = process.env.PORT || 5000;

/* ── Middleware ── */
app.use(cors({
  origin:      process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* ── Rate limiting ── */
app.use("/api/",      rateLimit({ windowMs: 15*60*1000, max: 100 }));
app.use("/api/auth/", rateLimit({ windowMs: 15*60*1000, max: 20  }));

/* ── Routes ── */
app.use("/api/auth",    authRoutes);
app.use("/api/infer",   inferRoutes);
app.use("/api/history", historyRoutes);

app.get("/api/health", (_, res) =>
  res.json({ status: "ok", timestamp: new Date().toISOString() })
);

/* ── Start ── */
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log("✓ MongoDB connected");
    app.listen(PORT, () =>
      console.log(`✓ Server running → http://localhost:${PORT}`)
    );
  })
  .catch(err => {
    console.error("✗ MongoDB failed:", err.message);
    process.exit(1);
  });