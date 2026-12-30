const bcrypt = require("bcrypt");
const { mongoose, connectDB } = require("./config/db");
const { User, Property, Unit, Tenancy, RentSchedule, Payment } = require("./models");
const { cascadeDeleteProperties, cascadeDeleteUser } = require("./utils/cascade");

async function seed() {
  await connectDB();

  try {
    // 1. Get or create owner@example.com
    let owner = await User.findOne({ email: "owner@example.com" });
    if (!owner) {
      const hashedPw = await bcrypt.hash("Password123", 10);
      owner = await User.create({
        name: "Premium Owner",
        email: "owner@example.com",
        password: hashedPw,
        role: "owner",
      });
      console.log("Created owner user.");
    } else {
      console.log("Found existing owner user.");
    }

    // Clean up existing data for this owner to allow clean re-runs of seed
    const existingProperties = await Property.find({ owner_id: owner._id }, { _id: 1 }).lean();
    if (existingProperties.length > 0) {
      await cascadeDeleteProperties(existingProperties.map((p) => p._id));
      console.log("Cleaned up existing properties for owner.");
    }

    // Clean up any tenants created by previous seed runs to avoid unique constraint violations
    const seededEmails = [
      "alice@example.com",
      "bob@example.com",
      "charlie@example.com",
      "diana@example.com",
    ];
    const existingTenants = await User.find({ email: { $in: seededEmails } }, { _id: 1 }).lean();
    for (const tenant of existingTenants) {
      await cascadeDeleteUser(tenant._id);
    }

    // 2. Create properties
    const prop1 = await Property.create({
      owner_id: owner._id,
      name: "Skyline Apartments",
      address: "1024 Blue Ridge Parkway, Sector 5",
    });

    const prop2 = await Property.create({
      owner_id: owner._id,
      name: "Oakwood Residences",
      address: "404 Forest Hills Road, Sector 11",
    });

    console.log("Created properties.");

    // 3. Create units
    const unit101 = await Unit.create({
      property_id: prop1._id,
      name: "101",
      rent_amount: 15000,
      due_day: 5,
      late_fee_percentage: 5,
      grace_period_days: 2,
    });

    const unit102 = await Unit.create({
      property_id: prop1._id,
      name: "102",
      rent_amount: 18000,
      due_day: 10,
      late_fee_percentage: 5,
      grace_period_days: 2,
    });

    const unitA1 = await Unit.create({
      property_id: prop2._id,
      name: "A-1",
      rent_amount: 25000,
      due_day: 1,
      late_fee_percentage: 10,
      grace_period_days: 3,
    });

    const unitB2 = await Unit.create({
      property_id: prop2._id,
      name: "B-2",
      rent_amount: 30000,
      due_day: 5,
      late_fee_percentage: 10,
      grace_period_days: 3,
    });

    console.log("Created units.");

    // 4. Create tenant users
    const hashedPw = await bcrypt.hash("Password123", 10);
    const [t1, t2, t3, t4] = await User.insertMany([
      { name: "Alice Green", email: "alice@example.com", password: hashedPw, role: "tenant" },
      { name: "Bob White", email: "bob@example.com", password: hashedPw, role: "tenant" },
      { name: "Charlie Black", email: "charlie@example.com", password: hashedPw, role: "tenant" },
      { name: "Diana Blue", email: "diana@example.com", password: hashedPw, role: "tenant" },
    ]);

    console.log("Created tenants.");

    // 5. Create tenancies
    const [ten1, ten2, ten3, ten4] = await Tenancy.insertMany([
      { tenant_id: t1._id, unit_id: unit101._id, move_in_date: "2026-01-01", deposit: 30000, is_active: true },
      { tenant_id: t2._id, unit_id: unit102._id, move_in_date: "2026-02-15", deposit: 36000, is_active: true },
      { tenant_id: t3._id, unit_id: unitA1._id, move_in_date: "2026-03-01", deposit: 50000, is_active: true },
      { tenant_id: t4._id, unit_id: unitB2._id, move_in_date: "2026-04-01", deposit: 60000, is_active: true },
    ]);

    console.log("Created tenancies.");

    // 6. Create Rent Schedules and Payments
    // June 2026 (Paid for all)
    const rJune1 = await RentSchedule.create({
      tenancy_id: ten1._id, month: 6, year: 2026, amount: 15000, due_date: "2026-06-05", status: "paid",
    });
    await Payment.create({
      rent_schedule_id: rJune1._id, amount: 15000, payment_method: "UPI", transaction_id: "TXN12345", status: "success",
    });

    const rJune2 = await RentSchedule.create({
      tenancy_id: ten2._id, month: 6, year: 2026, amount: 18000, due_date: "2026-06-10", status: "paid",
    });
    await Payment.create({
      rent_schedule_id: rJune2._id, amount: 18000, payment_method: "NetBanking", transaction_id: "TXN12346", status: "success",
    });

    const rJune3 = await RentSchedule.create({
      tenancy_id: ten3._id, month: 6, year: 2026, amount: 25000, due_date: "2026-06-01", status: "paid",
    });
    await Payment.create({
      rent_schedule_id: rJune3._id, amount: 25000, payment_method: "Cash", transaction_id: "TXN12347", status: "success",
    });

    const rJune4 = await RentSchedule.create({
      tenancy_id: ten4._id, month: 6, year: 2026, amount: 30000, due_date: "2026-06-05", status: "paid",
    });
    await Payment.create({
      rent_schedule_id: rJune4._id, amount: 30000, payment_method: "UPI", transaction_id: "TXN12348", status: "success",
    });

    // July 2026 (Some paid, some partial, some overdue)
    const rJuly1 = await RentSchedule.create({
      tenancy_id: ten1._id, month: 7, year: 2026, amount: 15000, due_date: "2026-07-05", status: "paid",
    });
    await Payment.create({
      rent_schedule_id: rJuly1._id, amount: 15000, payment_method: "UPI", transaction_id: "TXN12349", status: "success",
    });

    const rJuly2 = await RentSchedule.create({
      tenancy_id: ten2._id, month: 7, year: 2026, amount: 18000, due_date: "2026-07-10", status: "partial",
    });
    await Payment.create({
      rent_schedule_id: rJuly2._id, amount: 10000, payment_method: "UPI", transaction_id: "TXN12350", status: "success",
    });

    await RentSchedule.create({
      tenancy_id: ten3._id, month: 7, year: 2026, amount: 25000, due_date: "2026-07-01", status: "pending",
    });

    await RentSchedule.create({
      tenancy_id: ten4._id, month: 7, year: 2026, amount: 30000, due_date: "2026-07-05", status: "pending",
    });

    console.log("Created rent schedules and payments.");
    console.log("Seeding complete successfully!");
  } finally {
    await mongoose.disconnect();
  }
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Error during seeding:", error);
    process.exit(1);
  });
