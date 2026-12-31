const { Tenancy, Unit, Property, RentSchedule, Payment, User } = require("../../models");
const { supportsTransactions, runWithOptionalTransaction } = require("../../config/db");
const { sendLateFeeNotice } = require("../../utils/email.service");
const { isValidObjectId, serializeDoc } = require("../../utils/mongo");
const { todayDateString, addDays } = require("../../utils/date");

const createHttpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const assertOwnerOfTenancy = async (ownerId, tenancyId) => {
  if (!isValidObjectId(tenancyId)) {
    throw createHttpError(400, "Valid tenancy_id is required");
  }

  const tenancy = await Tenancy.findById(tenancyId, { _id: 1, unit_id: 1 }).lean();
  if (!tenancy) {
    throw createHttpError(404, "Active tenancy not found");
  }

  const unit = await Unit.findById(tenancy.unit_id, { _id: 1, property_id: 1 }).lean();
  if (!unit) {
    throw createHttpError(404, "Active tenancy not found");
  }

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();
  if (!property) {
    throw createHttpError(403, "Access denied");
  }
};

const assertOwnerOfRentSchedule = async (ownerId, rentScheduleId) => {
  if (!isValidObjectId(rentScheduleId)) {
    throw createHttpError(400, "Valid rent schedule id is required");
  }

  const schedule = await RentSchedule.findById(rentScheduleId, { _id: 1, tenancy_id: 1 }).lean();
  if (!schedule) {
    throw createHttpError(404, "Rent schedule not found");
  }

  await assertOwnerOfTenancy(ownerId, schedule.tenancy_id);
};

const toNumber = (value) => Number(value || 0);
const roundMoney = (value) => Math.round(toNumber(value) * 100) / 100;

const addMonths = (dateStr, months) => {
  const [year, month, day] = dateStr.split("-").map(Number);
  // Anchor on day 1 so JS Date never overflows month-end dates (e.g. Jan 31 + 1m -> Feb, not Mar).
  const date = new Date(year, month - 1 + months, 1);
  const targetYear = date.getFullYear();
  const targetMonth = date.getMonth() + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const safeDay = Math.min(day, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
};

const getDueDate = (year, month, moveInDateStr) => {
  const moveInParts = String(moveInDateStr || "").split("-");
  const parsedDay = Number(moveInParts[2]);
  const parsedYear = Number(moveInParts[0]);
  const parsedMonth = Number(moveInParts[1]);
  const fallbackDay = new Date(moveInDateStr).getDate();
  const joinDay = Number.isInteger(parsedDay) && parsedDay > 0 ? parsedDay : fallbackDay;
  const moveInDate =
    Number.isInteger(parsedYear) && Number.isInteger(parsedMonth) && Number.isInteger(parsedDay)
      ? new Date(parsedYear, parsedMonth - 1, parsedDay)
      : new Date(moveInDateStr);

  const getAnniversary = (targetYear, targetMonth, day) => {
    const maxAnniversaryDay = new Date(targetYear, targetMonth, 0).getDate();
    const safeDay = Math.min(day, maxAnniversaryDay);
    return new Date(targetYear, targetMonth - 1, safeDay);
  };

  let anniversary = getAnniversary(year, month, joinDay);

  // Due date is the first valid join-cycle anniversary strictly after move-in.
  let guard = 0;
  while (anniversary <= moveInDate && guard < 36) {
    const nextMonthAnchor = new Date(anniversary.getFullYear(), anniversary.getMonth() + 1, 1);
    anniversary = getAnniversary(
      nextMonthAnchor.getFullYear(),
      nextMonthAnchor.getMonth() + 1,
      joinDay
    );
    guard += 1;
  }

  return `${anniversary.getFullYear()}-${String(anniversary.getMonth() + 1).padStart(2, "0")}-${String(anniversary.getDate()).padStart(2, "0")}`;
};

const getPaymentStatus = (totalPaid, totalDue) => {
  if (totalPaid >= totalDue) {
    return "paid";
  }

  if (totalPaid > 0) {
    return "partial";
  }

  return "pending";
};

const generateMonthlyRent = async (tenancyId, month, year) => {
  if (!isValidObjectId(tenancyId)) {
    throw createHttpError(400, "Valid tenancy_id is required");
  }

  const tenancy = await Tenancy.findOne({ _id: tenancyId, is_active: true }).lean();
  if (!tenancy) {
    throw createHttpError(404, "Active tenancy not found");
  }

  const unit = await Unit.findById(tenancy.unit_id, { rent_amount: 1 }).lean();
  if (!unit) {
    throw createHttpError(404, "Active tenancy not found");
  }

  // Get existing rent schedules for this tenancy
  const existingSchedules = await RentSchedule.find(
    { tenancy_id: tenancy._id },
    { month: 1, year: 1, due_date: 1 }
  )
    .sort({ year: -1, month: -1 })
    .lean();

  let dueDate;
  if (existingSchedules.length > 0) {
    const latest = existingSchedules[0];
    const latestVal = latest.year * 12 + latest.month;
    const targetVal = year * 12 + month;
    if (targetVal > latestVal) {
      const diff = targetVal - latestVal;
      dueDate = addMonths(latest.due_date, diff);
    } else {
      dueDate = getDueDate(year, month, tenancy.move_in_date);
    }
  } else {
    // No existing schedules. Compute the due date for the requested period based on move-in anniversary.
    dueDate = getDueDate(year, month, tenancy.move_in_date);
  }

  try {
    const created = await RentSchedule.create({
      tenancy_id: tenancy._id,
      month,
      year,
      amount: unit.rent_amount,
      due_date: dueDate,
    });

    return serializeDoc(created);
  } catch (error) {
    if (error.code === 11000) {
      throw createHttpError(409, "Rent already generated for this tenancy and month");
    }
    throw error;
  }
};

const addPayment = async (rentScheduleId, data) => {
  if (!isValidObjectId(rentScheduleId)) {
    throw createHttpError(400, "Valid rent schedule id is required");
  }

  const paymentAmount = roundMoney(data.amount);
  const canTransact = await supportsTransactions();

  if (canTransact) {
    return runWithOptionalTransaction(async (session) => {
      const opts = session ? { session } : {};
      const schedule = await RentSchedule.findById(rentScheduleId, null, opts).lean();
      if (!schedule) {
        throw createHttpError(404, "Rent schedule not found");
      }

      const payments = await Payment.find(
        { rent_schedule_id: schedule._id, status: "success" },
        { amount: 1 },
        opts
      ).lean();

      const paidBeforeThisPayment = roundMoney(
        payments.reduce((sum, p) => sum + toNumber(p.amount), 0)
      );
      const totalDue = roundMoney(toNumber(schedule.amount) + toNumber(schedule.late_fee));
      const statusBeforePayment = getPaymentStatus(paidBeforeThisPayment, totalDue);
      const outstandingBeforePayment = roundMoney(Math.max(totalDue - paidBeforeThisPayment, 0));

      if (statusBeforePayment === "paid") {
        throw createHttpError(400, "Rent schedule is already paid");
      }

      if (paymentAmount > outstandingBeforePayment) {
        throw createHttpError(
          400,
          `Payment exceeds outstanding balance of ${outstandingBeforePayment.toFixed(2)}`
        );
      }

      await Payment.create(
        [
          {
            rent_schedule_id: schedule._id,
            amount: paymentAmount,
            payment_method: data.method,
            transaction_id: data.txn_id || null,
          },
        ],
        opts
      );

      const totalPaid = roundMoney(paidBeforeThisPayment + paymentAmount);
      const status = getPaymentStatus(totalPaid, totalDue);

      await RentSchedule.updateOne({ _id: schedule._id }, { $set: { status } }, opts);

      return {
        totalPaid,
        totalDue,
        outstanding: roundMoney(Math.max(totalDue - totalPaid, 0)),
        status,
      };
    });
  }

  // Standalone fallback with post-insert verification and compensating rollback.
  const schedule = await RentSchedule.findById(rentScheduleId).lean();
  if (!schedule) {
    throw createHttpError(404, "Rent schedule not found");
  }

  const existingPayments = await Payment.find(
    { rent_schedule_id: schedule._id, status: "success" },
    { amount: 1 }
  ).lean();

  const paidBefore = roundMoney(existingPayments.reduce((sum, p) => sum + toNumber(p.amount), 0));
  const totalDue = roundMoney(toNumber(schedule.amount) + toNumber(schedule.late_fee));
  const outstandingBefore = roundMoney(Math.max(totalDue - paidBefore, 0));

  if (getPaymentStatus(paidBefore, totalDue) === "paid") {
    throw createHttpError(400, "Rent schedule is already paid");
  }

  if (paymentAmount > outstandingBefore) {
    throw createHttpError(
      400,
      `Payment exceeds outstanding balance of ${outstandingBefore.toFixed(2)}`
    );
  }

  const created = await Payment.create({
    rent_schedule_id: schedule._id,
    amount: paymentAmount,
    payment_method: data.method,
    transaction_id: data.txn_id || null,
  });

  try {
    const allPayments = await Payment.find(
      { rent_schedule_id: schedule._id, status: "success" },
      { amount: 1 }
    ).lean();
    const totalPaid = roundMoney(allPayments.reduce((sum, p) => sum + toNumber(p.amount), 0));

    if (totalPaid > totalDue) {
      const actualPaidBefore = roundMoney(Math.max(totalPaid - paymentAmount, 0));
      if (actualPaidBefore >= totalDue) {
        throw createHttpError(400, "Rent schedule is already paid");
      }
      throw createHttpError(
        400,
        `Payment exceeds outstanding balance of ${roundMoney(Math.max(totalDue - actualPaidBefore, 0)).toFixed(2)}`
      );
    }

    const status = getPaymentStatus(totalPaid, totalDue);
    await RentSchedule.updateOne({ _id: schedule._id }, { $set: { status } });

    return {
      totalPaid,
      totalDue,
      outstanding: roundMoney(Math.max(totalDue - totalPaid, 0)),
      status,
    };
  } catch (error) {
    await Payment.deleteOne({ _id: created._id }).catch(() => {});
    throw error;
  }
};

const applyLateFees = async () => {
  const today = todayDateString();

  const candidateSchedules = await RentSchedule.find({
    status: { $ne: "paid" },
    $or: [{ late_fee: 0 }, { late_fee: null }, { late_fee: { $exists: false } }],
  }).lean();

  if (candidateSchedules.length === 0) {
    return { appliedCount: 0, notificationsSent: 0 };
  }

  const tenancyIds = [...new Set(candidateSchedules.map((s) => String(s.tenancy_id)))];
  const tenancies = await Tenancy.find({ _id: { $in: tenancyIds } }).lean();
  const tenancyById = new Map(tenancies.map((t) => [String(t._id), t]));

  const unitIds = [...new Set(tenancies.map((t) => String(t.unit_id)))];
  const units = await Unit.find({ _id: { $in: unitIds } }).lean();
  const unitById = new Map(units.map((u) => [String(u._id), u]));

  const tenantIds = [...new Set(tenancies.map((t) => String(t.tenant_id)))];
  const tenants = await User.find({ _id: { $in: tenantIds } }, { email: 1 }).lean();
  const tenantById = new Map(tenants.map((u) => [String(u._id), u]));

  const appliedRows = [];

  for (const schedule of candidateSchedules) {
    const tenancy = tenancyById.get(String(schedule.tenancy_id));
    if (!tenancy) continue;
    const unit = unitById.get(String(tenancy.unit_id));
    if (!unit || !(toNumber(unit.late_fee_percentage) > 0) || !schedule.due_date) continue;

    const graceDeadline = addDays(schedule.due_date, toNumber(unit.grace_period_days));
    if (!graceDeadline || today <= graceDeadline) continue;

    const lateFee = roundMoney(toNumber(schedule.amount) * (toNumber(unit.late_fee_percentage) / 100));

    const updated = await RentSchedule.findOneAndUpdate(
      {
        _id: schedule._id,
        status: { $ne: "paid" },
        $or: [{ late_fee: 0 }, { late_fee: null }, { late_fee: { $exists: false } }],
      },
      { $set: { late_fee: lateFee } },
      { returnDocument: "after" }
    ).lean();

    if (updated) {
      const tenant = tenantById.get(String(tenancy.tenant_id));
      appliedRows.push({
        amount: updated.amount,
        late_fee: updated.late_fee,
        due_date: updated.due_date,
        email: tenant?.email || null,
        percentage: unit.late_fee_percentage,
      });
    }
  }

  let notificationsSent = 0;
  for (const row of appliedRows) {
    if (!row.email) continue;
    const sent = await sendLateFeeNotice(row.email, row.amount, row.late_fee, row.due_date, row.percentage);
    if (sent) {
      notificationsSent += 1;
    }
  }

  return { appliedCount: appliedRows.length, notificationsSent };
};

const autoGenerateRentSchedules = async ({ tenancyIds } = {}) => {
  const filter = { is_active: true };
  if (Array.isArray(tenancyIds)) {
    if (tenancyIds.length === 0) return;
    filter._id = { $in: tenancyIds };
  }

  // Get active tenancies within scope
  const activeTenancies = await Tenancy.find(filter, { _id: 1, move_in_date: 1 }).lean();

  const [targetYear, targetMonth] = todayDateString().split("-").map(Number);

  for (const tenancy of activeTenancies) {
    const tenancyId = String(tenancy._id);
    const moveInDate = tenancy.move_in_date;

    if (!moveInDate) continue;

    // Get the latest generated rent schedule for this tenancy
    const latest = await RentSchedule.findOne(
      { tenancy_id: tenancy._id },
      { month: 1, year: 1 }
    )
      .sort({ year: -1, month: -1 })
      .lean();

    let startMonth, startYear;
    if (latest) {
      startMonth = latest.month + 1;
      startYear = latest.year;
      if (startMonth > 12) {
        startMonth = 1;
        startYear++;
      }
    } else {
      const parts = moveInDate.split("-").map(Number);
      startYear = parts[0];
      startMonth = parts[1];
    }

    let currMonth = startMonth;
    let currYear = startYear;

    // Generate up to target month/year
    while (currYear < targetYear || (currYear === targetYear && currMonth <= targetMonth)) {
      try {
        await generateMonthlyRent(tenancyId, currMonth, currYear);
      } catch (err) {
        // Ignore duplicate rent schedules error (status 409)
        if (err.status !== 409) {
          console.error(
            `[Auto-Generate] Failed for tenancy ${tenancyId}, period ${currMonth}/${currYear}:`,
            err.message
          );
        }
      }

      currMonth++;
      if (currMonth > 12) {
        currMonth = 1;
        currYear++;
      }
    }
  }
};

module.exports = {
  generateMonthlyRent,
  addPayment,
  applyLateFees,
  autoGenerateRentSchedules,
  assertOwnerOfTenancy,
  assertOwnerOfRentSchedule,
  getPaymentStatus,
  getDueDate,
  addMonths,
};
