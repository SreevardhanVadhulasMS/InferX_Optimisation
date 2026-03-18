const express = require("express");
const jwt     = require("jsonwebtoken");
const axios   = require("axios");
const User    = require("../models/User");

const router = express.Router();

function makeToken(user) {
  return jwt.sign(
    { id: user._id, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

/* ── POST /api/auth/register ── */
router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password)
      return res.status(400).json({ message: "All fields are required." });

    if (password.length < 8)
      return res.status(400).json({ message: "Password must be at least 8 characters." });

    const exists = await User.findOne({ email });
    if (exists)
      return res.status(409).json({ message: "An account with this email already exists." });

    const user  = await User.create({ name, email, password, authProvider: "local" });
    const token = makeToken(user);

    res.status(201).json({
      token,
      user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar },
    });
  } catch (err) {
    console.error("[Auth] Register error:", err.message);
    res.status(500).json({ message: "Server error. Please try again." });
  }
});

/* ── POST /api/auth/login ── */
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ message: "Email and password are required." });

    const user = await User.findOne({ email });
    if (!user || user.authProvider === "google")
      return res.status(401).json({ message: "Invalid email or password." });

    const valid = await user.comparePassword(password);
    if (!valid)
      return res.status(401).json({ message: "Invalid email or password." });

    const token = makeToken(user);

    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar },
    });
  } catch (err) {
    console.error("[Auth] Login error:", err.message);
    res.status(500).json({ message: "Server error. Please try again." });
  }
});

/* ── GET /api/auth/google ── redirect to Google ── */
router.get("/google", (req, res) => {
  const params = new URLSearchParams({
    client_id:     process.env.GOOGLE_CLIENT_ID,
    redirect_uri:  process.env.GOOGLE_CALLBACK_URL,
    response_type: "code",
    scope:         "openid email profile",
    access_type:   "offline",
    prompt:        "select_account",
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

/* ── GET /api/auth/google/callback ── */
router.get("/google/callback", async (req, res) => {
  const { code } = req.query;

  if (!code) {
    console.error("[Auth] Google callback: no code received");
    return res.redirect(`${process.env.CLIENT_URL}/login?error=google_failed`);
  }

  try {
    // Exchange code for tokens
    const tokenRes = await axios.post("https://oauth2.googleapis.com/token", {
      code,
      client_id:     process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri:  process.env.GOOGLE_CALLBACK_URL,
      grant_type:    "authorization_code",
    });

    const { access_token } = tokenRes.data;

    // Get user profile from Google
    const profileRes = await axios.get("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });

    const { id, email, name, picture } = profileRes.data;

    // Find or create user
    let user = await User.findOne({ $or: [{ googleId: id }, { email }] });

    if (!user) {
      user = await User.create({
        name,
        email,
        googleId:     id,
        authProvider: "google",
        avatar:       picture,
        password:     null,
      });
    } else if (!user.googleId) {
      // Existing local account — link Google to it
      user.googleId     = id;
      user.authProvider = "google";
      user.avatar       = picture;
      await user.save();
    }

    const token    = makeToken(user);
    const userJson = encodeURIComponent(JSON.stringify({
      id:     user._id,
      name:   user.name,
      email:  user.email,
      avatar: user.avatar,
    }));

    // Redirect to frontend with token
    res.redirect(`${process.env.CLIENT_URL}/auth/success?token=${token}&user=${userJson}`);

  } catch (err) {
    console.error("[Auth] Google callback error:", err.response?.data || err.message);
    res.redirect(`${process.env.CLIENT_URL}/login?error=google_failed`);
  }
});

/* ── GET /api/auth/me ── verify token ── */
router.get("/me", async (req, res) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer "))
      return res.status(401).json({ message: "Not authenticated." });

    const decoded = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET);
    const user    = await User.findById(decoded.id).select("-password");
    if (!user) return res.status(404).json({ message: "User not found." });

    res.json({ id: user._id, name: user.name, email: user.email, avatar: user.avatar });
  } catch {
    res.status(401).json({ message: "Invalid or expired token." });
  }
});

module.exports = router;