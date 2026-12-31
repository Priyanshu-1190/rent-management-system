const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const { z } = require("zod");

const { validate } = require("../src/middleware/validate.middleware");
const { protect } = require("../src/middleware/auth.middleware");
const { errorHandler } = require("../src/middleware/error.middleware");

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("validate middleware", () => {
  const schema = z.object({ name: z.string().trim().min(2) });

  it("replaces req.body with parsed data when valid", () => {
    const req = { body: { name: "  Alice  " } };
    const res = createMockRes();
    let calledNext = false;

    validate(schema)(req, res, () => {
      calledNext = true;
    });

    assert.equal(calledNext, true);
    assert.equal(req.body.name, "Alice");
  });

  it("returns 400 with field-level details on validation failure", () => {
    const req = { body: { name: "A" } };
    const res = createMockRes();
    let calledNext = false;

    validate(schema)(req, res, () => {
      calledNext = true;
    });

    assert.equal(calledNext, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "Validation failed");
    assert.equal(res.body.details[0].field, "name");
  });
});

describe("protect middleware", () => {
  it("rejects requests without a token", () => {
    const req = { cookies: {}, headers: {} };
    const res = createMockRes();
    let calledNext = false;

    protect(req, res, () => {
      calledNext = true;
    });

    assert.equal(calledNext, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, "No token provided");
  });

  it("accepts a valid Bearer token and populates req.user", () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "middleware-test-secret";

    try {
      const token = jwt.sign({ id: "u1", role: "owner", email: "o@e.com" }, process.env.JWT_SECRET);
      const req = { cookies: {}, headers: { authorization: `Bearer ${token}` } };
      const res = createMockRes();
      let calledNext = false;

      protect(req, res, () => {
        calledNext = true;
      });

      assert.equal(calledNext, true);
      assert.equal(req.user.id, "u1");
      assert.equal(req.user.role, "owner");
    } finally {
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
    }
  });
});

describe("errorHandler middleware", () => {
  const req = { method: "POST", originalUrl: "/api/test" };

  it("maps malformed JSON syntax errors to 400", () => {
    const res = createMockRes();
    errorHandler({ type: "entity.parse.failed", message: "Unexpected token" }, req, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "Invalid JSON payload");
  });

  it("maps Multer file size errors to 400", () => {
    const res = createMockRes();
    errorHandler(new multer.MulterError("LIMIT_FILE_SIZE"), req, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /10MB/);
  });

  it("maps duplicate key error (11000) to 409", () => {
    const res = createMockRes();
    errorHandler({ code: 11000, message: "dup key" }, req, res, () => {});
    assert.equal(res.statusCode, 409);
  });

  it("maps CastError to 400 and hides internal 500 messages in production", () => {
    const resCast = createMockRes();
    errorHandler({ name: "CastError", message: "cast failed" }, req, resCast, () => {});
    assert.equal(resCast.statusCode, 400);

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const res500 = createMockRes();
      errorHandler(new Error("sensitive db detail"), req, res500, () => {});
      assert.equal(res500.statusCode, 500);
      assert.equal(res500.body.error, "Internal Server Error");
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });
});
