const express = require("express");
const { mongoose } = require("../config/db");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({ error: "Database is not connected" });
    }

    await mongoose.connection.db.admin().command({ ping: 1 });
    return res.json([{ now: new Date().toISOString() }]);
  } catch (error) {
    console.error("Database connection error:", error.message);
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;
