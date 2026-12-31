const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { registerSchema, loginSchema } = require("../src/modules/auth/auth.validation");
const { createPropertySchema, leaseAgreementSchema } = require("../src/modules/property/property.validation");
const { createUnitSchema } = require("../src/modules/unit/unit.validation");
const { createTenancySchema } = require("../src/modules/tenancy/tenancy.validation");
const { generateRentSchema, payRentSchema } = require("../src/modules/rent/rent.validation");
const { sendInviteSchema } = require("../src/modules/invite/invite.validation");

const VALID_OID = "507f1f77bcf86cd799439011";

describe("Zod validation schemas", () => {
  it("validates registration payloads and enforces role enum message", () => {
    const ok = registerSchema.parse({
      name: "  Alice Green  ",
      email: "  alice@example.com ",
      password: "Password123",
      role: "owner",
    });
    assert.equal(ok.name, "Alice Green");
    assert.equal(ok.email, "alice@example.com");

    const badRole = registerSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      password: "Password123",
      role: "admin",
    });
    assert.equal(badRole.success, false);
    assert.equal(badRole.error.issues[0].message, "Role must be either owner or tenant");

    const shortPass = registerSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      password: "123",
      role: "tenant",
    });
    assert.equal(shortPass.success, false);
  });

  it("validates login payloads", () => {
    assert.equal(
      loginSchema.safeParse({ email: "bob@example.com", password: "secret" }).success,
      true
    );
    assert.equal(
      loginSchema.safeParse({ email: "not-an-email", password: "secret" }).success,
      false
    );
    assert.equal(
      loginSchema.safeParse({ email: "bob@example.com", password: "" }).success,
      false
    );
  });

  it("requires non-empty trimmed property name and address", () => {
    const ok = createPropertySchema.parse({
      name: "  Skyline Apartments  ",
      address: "  1024 Blue Ridge  ",
    });
    assert.equal(ok.name, "Skyline Apartments");
    assert.equal(ok.address, "1024 Blue Ridge");

    assert.equal(
      createPropertySchema.safeParse({ name: "Skyline", address: "   " }).success,
      false
    );
    assert.equal(
      createPropertySchema.safeParse({ name: "A", address: "123 Main St" }).success,
      false
    );
    assert.equal(leaseAgreementSchema.safeParse({ lease_agreement: null }).success, true);
  });

  it("validates unit numeric bounds and defaults", () => {
    const ok = createUnitSchema.parse({
      name: "  101  ",
      rent_amount: "15000",
    });
    assert.equal(ok.name, "101");
    assert.equal(ok.rent_amount, 15000);
    assert.equal(ok.due_day, 1);
    assert.equal(ok.late_fee_percentage, 0);
    assert.equal(ok.grace_period_days, 0);

    assert.equal(createUnitSchema.safeParse({ name: "101", rent_amount: 0 }).success, false);
    assert.equal(
      createUnitSchema.safeParse({ name: "101", rent_amount: 1000, due_day: 32 }).success,
      false
    );
    assert.equal(
      createUnitSchema.safeParse({ name: "101", rent_amount: 1000, late_fee_percentage: 101 }).success,
      false
    );
    assert.equal(
      createUnitSchema.safeParse({ name: "101", rent_amount: 1000, grace_period_days: -1 }).success,
      false
    );
  });

  it("validates tenancy ObjectIds and YYYY-MM-DD move_in_date", () => {
    assert.equal(
      createTenancySchema.safeParse({
        tenant_id: VALID_OID,
        unit_id: VALID_OID,
        move_in_date: "2026-05-01",
        deposit: "25000",
      }).success,
      true
    );
    assert.equal(
      createTenancySchema.safeParse({
        tenant_id: "123",
        unit_id: VALID_OID,
        move_in_date: "2026-05-01",
      }).success,
      false
    );
    assert.equal(
      createTenancySchema.safeParse({
        tenant_id: VALID_OID,
        unit_id: VALID_OID,
        move_in_date: "05/01/2026",
      }).success,
      false
    );
    assert.equal(
      createTenancySchema.safeParse({
        tenant_id: VALID_OID,
        unit_id: VALID_OID,
        move_in_date: "2026-05-01",
        deposit: -10,
      }).success,
      false
    );
  });

  it("validates rent generation and payment payloads", () => {
    assert.equal(
      generateRentSchema.safeParse({ tenancy_id: VALID_OID, month: "12", year: "2026" }).success,
      true
    );
    assert.equal(
      generateRentSchema.safeParse({ tenancy_id: VALID_OID, month: 13, year: 2026 }).success,
      false
    );
    assert.equal(
      generateRentSchema.safeParse({ tenancy_id: "bad-id", month: 6, year: 2026 }).success,
      false
    );

    assert.equal(
      payRentSchema.safeParse({ amount: "1500.50", method: "upi", txn_id: "TXN1" }).success,
      true
    );
    assert.equal(payRentSchema.safeParse({ amount: 0, method: "cash" }).success, false);
    assert.equal(payRentSchema.safeParse({ amount: 100, method: "" }).success, false);
  });

  it("validates invite payloads with MongoDB ObjectId and YYYY-MM-DD date", () => {
    const ok = sendInviteSchema.parse({
      tenant_email: "  tenant@example.com ",
      unit_id: VALID_OID,
      move_in_date: "2026-07-01",
    });
    assert.equal(ok.tenant_email, "tenant@example.com");
    assert.equal(ok.deposit, 0);

    assert.equal(
      sendInviteSchema.safeParse({
        tenant_email: "bad-email",
        unit_id: VALID_OID,
        move_in_date: "2026-07-01",
      }).success,
      false
    );
    assert.equal(
      sendInviteSchema.safeParse({
        tenant_email: "tenant@example.com",
        unit_id: "42",
        move_in_date: "2026-07-01",
      }).success,
      false
    );
    assert.equal(
      sendInviteSchema.safeParse({
        tenant_email: "tenant@example.com",
        unit_id: VALID_OID,
        move_in_date: "2026-07-01",
        deposit: -5,
      }).success,
      false
    );
  });
});
