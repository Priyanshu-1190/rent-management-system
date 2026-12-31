const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { addDays, diffDays, todayDateString } = require("../src/utils/date");
const { isValidObjectId, escapeRegex, serializeDoc } = require("../src/utils/mongo");
const { generateToken } = require("../src/utils/jwt");
const { getPaymentStatus, getDueDate, addMonths } = require("../src/modules/rent/rent.service");

describe("Date utilities", () => {
  it("returns todayDateString in YYYY-MM-DD format", () => {
    assert.match(todayDateString("Asia/Kolkata"), /^\d{4}-\d{2}-\d{2}$/);
  });

  it("handles month boundaries and leap years in addDays", () => {
    assert.equal(addDays("2024-02-28", 1), "2024-02-29");
    assert.equal(addDays("2025-02-28", 1), "2025-03-01");
    assert.equal(addDays("2026-12-31", 2), "2027-01-02");
    assert.equal(addDays("not-a-date", 1), null);
  });

  it("computes exact day differences in diffDays", () => {
    assert.equal(diffDays("2026-07-10", "2026-07-05"), 5);
    assert.equal(diffDays("2026-07-05", "2026-07-05"), 0);
    assert.equal(diffDays("2026-07-01", "2026-07-05"), -4);
    assert.equal(diffDays("bad", "2026-07-05"), null);
  });
});

describe("Mongo utilities", () => {
  it("validates ObjectId strings and instances", () => {
    const oid = new mongoose.Types.ObjectId();
    assert.equal(isValidObjectId(oid), true);
    assert.equal(isValidObjectId(oid.toString()), true);
    assert.equal(isValidObjectId("invalid-id"), false);
    assert.equal(isValidObjectId(null), false);
    assert.equal(isValidObjectId(12345), false);
  });

  it("escapes regex special characters", () => {
    assert.equal(escapeRegex("Unit A+1 (Top)?"), "Unit A\\+1 \\(Top\\)\\?");
  });

  it("serializes Mongoose-style documents cleanly", () => {
    const id = new mongoose.Types.ObjectId();
    const refId = new mongoose.Types.ObjectId();
    const result = serializeDoc({
      _id: id,
      __v: 0,
      owner_id: refId,
      tags: [refId],
      name: "Oakwood",
    });

    assert.deepEqual(result, {
      id: id.toString(),
      owner_id: refId.toString(),
      tags: [refId.toString()],
      name: "Oakwood",
    });
    assert.equal(serializeDoc(null), null);
  });
});

describe("Rent calculation helpers", () => {
  it("determines payment status accurately", () => {
    assert.equal(getPaymentStatus(0, 10000), "pending");
    assert.equal(getPaymentStatus(4000, 10000), "partial");
    assert.equal(getPaymentStatus(10000, 10000), "paid");
    assert.equal(getPaymentStatus(10500, 10000), "paid");
  });

  it("clamps month-end days in addMonths", () => {
    assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
    assert.equal(addMonths("2024-01-31", 1), "2024-02-29");
    assert.equal(addMonths("2026-05-15", 2), "2026-07-15");
  });

  it("computes the first join-cycle anniversary strictly after move-in", () => {
    assert.equal(getDueDate(2026, 1, "2026-01-01"), "2026-02-01");
    assert.equal(getDueDate(2026, 3, "2026-01-15"), "2026-03-15");
    assert.equal(getDueDate(2026, 1, "2026-01-31"), "2026-02-28");
  });
});

describe("JWT helper", () => {
  it("signs tokens with user claims and honors JWT_EXPIRES_IN", () => {
    const prevSecret = process.env.JWT_SECRET;
    const prevExpiry = process.env.JWT_EXPIRES_IN;
    process.env.JWT_SECRET = "test-secret-for-unit-tests";
    process.env.JWT_EXPIRES_IN = "2h";

    try {
      const token = generateToken({
        id: "507f1f77bcf86cd799439011",
        email: "owner@example.com",
        role: "owner",
        name: "Owner",
      });
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      assert.equal(decoded.id, "507f1f77bcf86cd799439011");
      assert.equal(decoded.role, "owner");
      assert.ok(decoded.exp - decoded.iat === 7200);
    } finally {
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
      if (prevExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
      else process.env.JWT_EXPIRES_IN = prevExpiry;
    }
  });
});
