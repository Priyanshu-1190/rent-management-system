const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
require("dotenv").config();
const { connectDB } = require("./config/db");
const { authLimiter, inviteLimiter, apiLimiter } = require("./middleware/rateLimiter.middleware");

const app = express();

// Security HTTP headers
app.use(helmet());

app.use(cookieParser());

const configuredClientUrl = process.env.CLIENT_URL || "http://localhost:3000";
const clientOrigin = /^https?:\/\//i.test(configuredClientUrl)
  ? new URL(configuredClientUrl).origin
  : new URL(`https://${configuredClientUrl}`).origin;

app.use(cors({
  origin: clientOrigin,
  credentials: true,
}));
app.use(express.json());

// General API rate limiter
app.use("/api/", apiLimiter);

app.get("/", (req, res) => {
  res.send("API is running");
});

// Routes
const testRoute = require("./routes/test.route");
const authRoutes = require("./modules/auth/auth.routes");
const propertyRoutes = require("./modules/property/property.routes");
const unitRoutes = require("./modules/unit/unit.routes");
const tenancyRoutes = require("./modules/tenancy/tenancy.routes");
const { protect } = require("./middleware/auth.middleware");
const rentRoutes = require("./modules/rent/rent.routes");
const dashboardRoutes = require("./modules/dashboard/dashboard.routes");
const receiptRoutes = require("./modules/receipt/receipt.routes");
const inviteRoutes = require("./modules/invite/invite.routes");

app.use("/db-test", testRoute);
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/properties", propertyRoutes);
app.use("/api/units", unitRoutes);
app.use("/api/tenancies", tenancyRoutes);
app.use("/api/rent", rentRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/receipts", receiptRoutes);
app.use("/api/invites", inviteLimiter, inviteRoutes);

app.get("/protected", protect, (req, res) => {
  res.json({ message: "Protected route", user: req.user });
});

// JSON 404 handler for unmatched routes
app.use((req, res) => {
  return res.status(404).json({ error: "Route not found" });
});

// Centralized error handler (must be after all routes)
const { errorHandler } = require("./middleware/error.middleware");
app.use(errorHandler);

const { initScheduler } = require("./scheduler");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  // Fail fast if critical secrets are missing
  if (!process.env.JWT_SECRET) {
    console.error("[STARTUP ERROR] Missing required environment variable: JWT_SECRET");
    process.exit(1);
  }

  const http = require("http");
  const server = http.createServer(app);

  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`[ERROR] Port ${PORT} is already in use. Kill the other process or use a different port.`);
    } else {
      console.error("[SERVER ERROR]", error.message);
    }
  });

  // Graceful error handling
  process.on("unhandledRejection", (reason) => {
    console.error("[UNHANDLED REJECTION]", reason);
  });

  process.on("uncaughtException", (error) => {
    console.error("[UNCAUGHT EXCEPTION]", error.message);
  });

  try {
    await connectDB();
    // Initialize scheduled jobs (late fees + reminders) after DB is ready
    initScheduler();
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("[STARTUP ERROR] Failed to connect to MongoDB:", error.message);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
