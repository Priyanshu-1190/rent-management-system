const express = require("express");
const { mongoose } = require("../config/db");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({ error: "Database is not connected" });
    }

    await mongoose.connection.db.admin().command({ ping: 1 });
    return res.json([{ now: new Date().toISOString() }]);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
