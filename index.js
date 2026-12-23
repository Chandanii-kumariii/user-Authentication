require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 5000;
const IS_VERCEL = Boolean(process.env.VERCEL);

app.use(cors());
app.use(express.json());

// MongoDB Connection
let lastDbError = null;
let connectionPromise = null;
let dbRetryTimer = null;

function classifyDbError(err) {
  const msg = String(err?.message || "").toLowerCase();
  if (msg.includes("bad auth") || msg.includes("authentication failed")) {
    return "Authentication failed (check username/password in MONGO_URI)";
  }
  if (msg.includes("enotfound") || msg.includes("querysrv")) {
    return "DNS lookup failed (check cluster hostname in MONGO_URI)";
  }
  if (msg.includes("uri") && (msg.includes("invalid") || msg.includes("scheme") || msg.includes("malformed"))) {
    return "Invalid MONGO_URI format (do not include 'MONGO_URI=' prefix or quotes)";
  }
  if (msg.includes("ssl") || msg.includes("tls") || msg.includes("certificate")) {
    return "TLS/SSL error connecting to MongoDB (check Atlas Network Access allows 0.0.0.0/0)";
  }
  if (msg.includes("timed out") || msg.includes("whitelist") || msg.includes("selection")) {
    return "Connection timed out (check Atlas Network Access allows 0.0.0.0/0)";
  }
  return err?.name || "Database connection failed";
}

function scheduleDbRetry() {
  if (IS_VERCEL || dbRetryTimer) return;
  dbRetryTimer = setTimeout(() => {
    dbRetryTimer = null;
    if (mongoose.connection.readyState !== 1) {
      connectDB();
    }
  }, 15000);
}

mongoose.connection.on("connected", () => {
  lastDbError = null;
  if (dbRetryTimer) {
    clearTimeout(dbRetryTimer);
    dbRetryTimer = null;
  }
});

mongoose.connection.on("disconnected", () => {
  scheduleDbRetry();
});

async function connectDB() {
  if (mongoose.connection.readyState === 1) return true;
  if (connectionPromise) return connectionPromise;

  const mongoUri = process.env.MONGO_URI?.trim();

  if (!mongoUri) {
    lastDbError = "MONGO_URI is not set";
    console.error("MONGO_URI is not set. Database routes will fail until configured.");
    return false;
  }

  connectionPromise = mongoose
    .connect(mongoUri, {
      serverSelectionTimeoutMS: 8000
    })
    .then(() => {
      lastDbError = null;
      console.log("MongoDB Connected");
      return true;
    })
    .catch((err) => {
      lastDbError = classifyDbError(err);
      console.error("MongoDB Connection Error:", err.message);
      scheduleDbRetry();
      return false;
    })
    .finally(() => {
      connectionPromise = null;
    });

  return connectionPromise;
}

if (!IS_VERCEL) {
  connectDB();
}

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is not set. Login and protected routes will fail until configured.");
}

// User Schema
const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true
  }
}, { timestamps: true });

const User = mongoose.models.User || mongoose.model("User", userSchema);

async function ensureDatabaseConnected(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    const connected = await connectDB();
    if (!connected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        message: "Database not connected. Please configure MONGO_URI and try again."
      });
    }
  }
  next();
}

// JWT Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  const token = authHeader && authHeader.startsWith("Bearer ")
    ? authHeader.split(" ")[1]
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Access token required"
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({
      message: "Server authentication is not configured"
    });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token"
    });
  }
}

// Health Check
app.get("/api/health", async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    await connectDB();
  }
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? "ok" : "degraded",
    db: dbConnected ? "connected" : "disconnected",
    jwtConfigured: Boolean(process.env.JWT_SECRET),
    ...(dbConnected ? {} : { dbReason: lastDbError || "Not connected" })
  });
});

// 1. USER REGISTRATION
app.post("/api/auth/register", ensureDatabaseConnected, async (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "All fields are required"
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters"
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered"
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name,
      email,
      password: hashedPassword
    });

    return res.status(201).json({
      message: "Registration successful",
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    console.error("REGISTER ERROR:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        message: "Email already registered"
      });
    }

    return res.status(500).json({
      message: "Server error"
    });
  }
});

// 2. USER LOGIN
app.post("/api/auth/login", ensureDatabaseConnected, async (req, res) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required"
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error("LOGIN ERROR: JWT_SECRET is not set");
      return res.status(500).json({
        message: "Server authentication is not configured"
      });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    // Compare password with bcrypt hash
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    // Generate JWT Token
    const token = jwt.sign(
      {
        userId: user._id.toString(),
        role: "user"
      },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "1h"
      }
    );

    return res.json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    console.error("LOGIN ERROR:", error);
    return res.status(500).json({
      message: "Server error"
    });
  }
});

// 3. PROTECTED DASHBOARD
app.get("/api/dashboard", ensureDatabaseConnected, authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("-password");

    if (!user) {
      return res.status(404).json({
        message: "User not found"
      });
    }

    return res.json({
      message: "Dashboard data",
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    console.error("DASHBOARD ERROR:", error);
    return res.status(500).json({
      message: "Server error"
    });
  }
});

// 4. ADMIN AUTHORIZATION EXAMPLE
app.get("/api/admin", authenticateToken, (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({
      message: "Admin access only"
    });
  }

  return res.json({
    message: "Welcome Admin"
  });
});

app.get("/", (req, res) => {
  res.send("User Authentication API is Running Successfully!");
});

// 5. SERVER
if (!IS_VERCEL && require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
