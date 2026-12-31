const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "integration-test-secret";

const { app } = require("../src/index");

const VALID_OID = "507f1f77bcf86cd799439011";

describe("Express API security, validation, and error handling", () => {
  let server;
  let baseUrl;
  let tenantToken;
  let ownerToken;

  before(async () => {
    tenantToken = jwt.sign(
      { id: "507f1f77bcf86cd799439012", email: "tenant@example.com", role: "tenant", name: "Tenant" },
      process.env.JWT_SECRET
    );
    ownerToken = jwt.sign(
      { id: "507f1f77bcf86cd799439013", email: "owner@example.com", role: "owner", name: "Owner" },
      process.env.JWT_SECRET
    );

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("responds with health text and Helmet security headers on GET /", async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "API is running");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await fetch(`${baseUrl}/api/non-existent`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, "Route not found");
  });

  it("returns JSON 400 for malformed JSON bodies", async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, "Invalid JSON payload");
  });

  it("returns 503 on /db-test when MongoDB is disconnected", async () => {
    const res = await fetch(`${baseUrl}/db-test`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, "Database is not connected");
  });

  it("blocks unauthenticated access to protected endpoints", async () => {
    const endpoints = [
      ["GET", "/api/properties"],
      ["GET", "/api/dashboard/owner"],
      ["GET", "/api/dashboard/tenant"],
      ["GET", "/api/invites/sent"],
      ["POST", "/api/rent/generate"],
      ["POST", `/api/rent/pay/${VALID_OID}`],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(res.status, 401, `${method} ${path} should return 401`);
    }
  });

  it("enforces role-based authorization on owner/tenant routes", async () => {
    const cases = [
      ["POST", "/api/rent/generate", tenantToken, { tenancy_id: VALID_OID, month: 6, year: 2026 }],
      ["POST", `/api/rent/pay/${VALID_OID}`, tenantToken, { amount: 1000, method: "cash" }],
      ["POST", "/api/invites", tenantToken, { tenant_email: "a@b.com", unit_id: VALID_OID, move_in_date: "2026-07-01" }],
      ["GET", "/api/dashboard/owner", tenantToken],
      ["GET", "/api/dashboard/tenant", ownerToken],
    ];

    for (const [method, path, token, payload] of cases) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      assert.equal(res.status, 403, `${method} ${path} should return 403`);
    }
  });

  it("rejects invalid payloads with 400 and field-level details", async () => {
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "A",
        email: "bad-email",
        password: "123",
        role: "superadmin",
      }),
    });
    assert.equal(badReg.status, 400);
    const badRegBody = await badReg.json();
    assert.equal(badRegBody.error, "Validation failed");
    assert.ok(badRegBody.details.some((d) => d.field === "role" && d.message.includes("owner or tenant")));

    const badInvite = await fetch(`${baseUrl}/api/invites`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tenant_email: "not-an-email",
        unit_id: "invalid",
        move_in_date: "2026/07/01",
      }),
    });
    assert.equal(badInvite.status, 400);
    const badInviteBody = await badInvite.json();
    assert.equal(badInviteBody.error, "Validation failed");
    assert.ok(badInviteBody.details.length >= 3);

    const badPay = await fetch(`${baseUrl}/api/rent/pay/${VALID_OID}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: -100, method: "" }),
    });
    assert.equal(badPay.status, 400);
  });

  it("returns 404 for missing property images safely", async () => {
    const res = await fetch(`${baseUrl}/api/properties/images/does-not-exist.png`);
    assert.equal(res.status, 404);
  });
});
