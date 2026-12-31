const {
  Property,
  Unit,
  Tenancy,
  RentSchedule,
  Payment,
  User,
} = require("../../models");
const { autoGenerateRentSchedules } = require("../rent/rent.service");
const { todayDateString, addDays, diffDays } = require("../../utils/date");

const toNumber = (value) => Number(value || 0);
const isOutstandingStatus = (status) => ["pending", "partial", "overdue"].includes(status);

const computePaymentMeta = (schedule, paid, today) => {
  const amount = toNumber(schedule.amount);
  const lateFee = toNumber(schedule.late_fee);
  const totalDue = amount + lateFee;
  const pending = Math.max(totalDue - paid, 0);
  const dueDate = schedule.due_date;

  let due_in_days = null;
  let overdue_by_days = null;

  if (dueDate && paid < totalDue) {
    if (today <= dueDate) {
      due_in_days = diffDays(dueDate, today);
    } else {
      overdue_by_days = diffDays(today, dueDate);
    }
  }

  let payment_status;
  if (paid >= totalDue) {
    payment_status = "paid";
  } else if (paid > 0) {
    payment_status = "partial";
  } else if (dueDate && today > dueDate) {
    payment_status = "overdue";
  } else if (dueDate && today >= addDays(dueDate, -9)) {
    payment_status = "pending";
  } else {
    payment_status = "upcoming";
  }

  return {
    amount,
    late_fee: lateFee,
    total_due: totalDue,
    paid,
    pending,
    due_in_days,
    overdue_by_days,
    payment_status,
  };
};

const getOwnerDashboard = async (ownerId) => {
  const today = todayDateString();

  const propertyDocs = await Property.find({ owner_id: ownerId })
    .sort({ created_at: -1, _id: -1 })
    .lean();

  if (propertyDocs.length === 0) {
    return {
      totals: {
        total_properties: 0,
        total_units: 0,
        occupied_units: 0,
        total_rent: 0,
        total_collected: 0,
        total_pending: 0,
      },
      properties: [],
      rent_status: [],
    };
  }

  const propertyIds = propertyDocs.map((p) => p._id);
  const units = await Unit.find({ property_id: { $in: propertyIds } }).lean();
  const unitIds = units.map((u) => u._id);

  const activeTenancies = unitIds.length
    ? await Tenancy.find({ unit_id: { $in: unitIds }, is_active: true }).lean()
    : [];
  const activeTenancyIds = activeTenancies.map((t) => t._id);

  if (activeTenancyIds.length > 0) {
    await autoGenerateRentSchedules({ tenancyIds: activeTenancyIds });
  }

  const tenantIds = [...new Set(activeTenancies.map((t) => String(t.tenant_id)))];
  const [tenants, schedules] = await Promise.all([
    tenantIds.length
      ? User.find({ _id: { $in: tenantIds } }, { name: 1, email: 1 }).lean()
      : [],
    activeTenancyIds.length
      ? RentSchedule.find({ tenancy_id: { $in: activeTenancyIds } }).lean()
      : [],
  ]);

  const scheduleIds = schedules.map((s) => s._id);
  const payments = scheduleIds.length
    ? await Payment.find({ rent_schedule_id: { $in: scheduleIds } })
        .sort({ payment_date: -1, _id: -1 })
        .lean()
    : [];

  const propertyById = new Map(propertyDocs.map((p) => [String(p._id), p]));
  const unitById = new Map(units.map((u) => [String(u._id), u]));
  const tenancyById = new Map(activeTenancies.map((t) => [String(t._id), t]));
  const tenantById = new Map(tenants.map((t) => [String(t._id), t]));

  const unitsByPropertyId = new Map();
  for (const unit of units) {
    const key = String(unit.property_id);
    if (!unitsByPropertyId.has(key)) unitsByPropertyId.set(key, []);
    unitsByPropertyId.get(key).push(unit);
  }

  const activeTenancyByUnitId = new Map(
    activeTenancies.map((t) => [String(t.unit_id), t])
  );

  const paidByScheduleId = new Map();
  const paymentsByScheduleId = new Map();
  for (const payment of payments) {
    const schedKey = String(payment.rent_schedule_id);
    if (!paymentsByScheduleId.has(schedKey)) paymentsByScheduleId.set(schedKey, []);
    paymentsByScheduleId.get(schedKey).push({
      payment_id: String(payment._id),
      rent_id: schedKey,
      amount: toNumber(payment.amount),
      payment_method: payment.payment_method,
      payment_date: payment.payment_date,
      transaction_id: payment.transaction_id,
      status: payment.status,
    });

    if (payment.status === "success") {
      paidByScheduleId.set(
        schedKey,
        (paidByScheduleId.get(schedKey) || 0) + toNumber(payment.amount)
      );
    }
  }

  const schedulesByTenancyId = new Map();
  for (const schedule of schedules) {
    const tKey = String(schedule.tenancy_id);
    if (!schedulesByTenancyId.has(tKey)) schedulesByTenancyId.set(tKey, []);
    schedulesByTenancyId.get(tKey).push(schedule);
  }

  const properties = propertyDocs.map((property) => {
    const propUnits = unitsByPropertyId.get(String(property._id)) || [];
    let occupiedUnits = 0;
    let monthlyRent = 0;
    let totalCollected = 0;
    let totalPending = 0;

    for (const unit of propUnits) {
      monthlyRent += toNumber(unit.rent_amount);
      const tenancy = activeTenancyByUnitId.get(String(unit._id));
      if (!tenancy) continue;
      occupiedUnits += 1;

      const tenancySchedules = schedulesByTenancyId.get(String(tenancy._id)) || [];
      for (const schedule of tenancySchedules) {
        const paid = paidByScheduleId.get(String(schedule._id)) || 0;
        totalCollected += paid;

        if (schedule.due_date && today >= addDays(schedule.due_date, -9)) {
          totalPending += Math.max(
            toNumber(schedule.amount) + toNumber(schedule.late_fee) - paid,
            0
          );
        }
      }
    }

    return {
      property_id: String(property._id),
      property_name: property.name,
      total_units: propUnits.length,
      occupied_units: occupiedUnits,
      total_rent: monthlyRent,
      total_collected: totalCollected,
      total_pending: totalPending,
    };
  });

  const rent_status = [];
  for (const schedule of schedules) {
    const tenancy = tenancyById.get(String(schedule.tenancy_id));
    if (!tenancy) continue;
    const unit = unitById.get(String(tenancy.unit_id));
    if (!unit) continue;
    const property = propertyById.get(String(unit.property_id));
    const tenant = tenantById.get(String(tenancy.tenant_id));
    if (!property || !tenant) continue;

    const schedId = String(schedule._id);
    const paid = paidByScheduleId.get(schedId) || 0;
    const meta = computePaymentMeta(schedule, paid, today);

    rent_status.push({
      rent_id: schedId,
      property_id: String(property._id),
      property_name: property.name,
      unit_id: String(unit._id),
      unit_name: unit.name,
      tenant_id: String(tenant._id),
      tenant_name: tenant.name,
      tenant_email: tenant.email,
      month: schedule.month,
      year: schedule.year,
      status: schedule.status,
      ...meta,
      payments: paymentsByScheduleId.get(schedId) || [],
    });
  }

  rent_status.sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (b.month !== a.month) return b.month - a.month;
    const propCmp = String(a.property_name || "").localeCompare(String(b.property_name || ""));
    if (propCmp !== 0) return propCmp;
    return String(a.unit_name || "").localeCompare(String(b.unit_name || ""));
  });

  const totals = properties.reduce(
    (acc, property) => ({
      total_properties: acc.total_properties + 1,
      total_units: acc.total_units + property.total_units,
      occupied_units: acc.occupied_units + property.occupied_units,
      total_rent: acc.total_rent + property.total_rent,
      total_collected: acc.total_collected + property.total_collected,
      total_pending: acc.total_pending + property.total_pending,
    }),
    {
      total_properties: 0,
      total_units: 0,
      occupied_units: 0,
      total_rent: 0,
      total_collected: 0,
      total_pending: 0,
    }
  );

  return { totals, properties, rent_status };
};

const getTenantDashboard = async (tenantId) => {
  const today = todayDateString();

  const tenancies = await Tenancy.find({ tenant_id: tenantId }).lean();
  if (tenancies.length === 0) {
    return {
      summary: { total_rent: 0, total_paid: 0, total_pending: 0 },
      rent_history: [],
      active_tenancy: null,
      active_tenancies: [],
    };
  }

  const activeTenancyIds = tenancies.filter((t) => t.is_active).map((t) => t._id);
  if (activeTenancyIds.length > 0) {
    await autoGenerateRentSchedules({ tenancyIds: activeTenancyIds });
  }

  const tenancyIds = tenancies.map((t) => t._id);
  const unitIds = [...new Set(tenancies.map((t) => String(t.unit_id)))];

  const [units, schedules] = await Promise.all([
    Unit.find({ _id: { $in: unitIds } }).lean(),
    RentSchedule.find({ tenancy_id: { $in: tenancyIds } })
      .sort({ year: -1, month: -1, _id: -1 })
      .lean(),
  ]);

  const propertyIds = [...new Set(units.map((u) => String(u.property_id)))];
  const scheduleIds = schedules.map((s) => s._id);

  const [properties, payments] = await Promise.all([
    propertyIds.length ? Property.find({ _id: { $in: propertyIds } }).lean() : [],
    scheduleIds.length
      ? Payment.find({ rent_schedule_id: { $in: scheduleIds } })
          .sort({ payment_date: -1, _id: -1 })
          .lean()
      : [],
  ]);

  const tenancyById = new Map(tenancies.map((t) => [String(t._id), t]));
  const unitById = new Map(units.map((u) => [String(u._id), u]));
  const propertyById = new Map(properties.map((p) => [String(p._id), p]));

  const paidByScheduleId = new Map();
  const paymentsByScheduleId = new Map();
  for (const payment of payments) {
    const schedKey = String(payment.rent_schedule_id);
    if (!paymentsByScheduleId.has(schedKey)) paymentsByScheduleId.set(schedKey, []);
    paymentsByScheduleId.get(schedKey).push({
      payment_id: String(payment._id),
      rent_id: schedKey,
      amount: toNumber(payment.amount),
      payment_method: payment.payment_method,
      payment_date: payment.payment_date,
      transaction_id: payment.transaction_id,
      status: payment.status,
    });

    if (payment.status === "success") {
      paidByScheduleId.set(
        schedKey,
        (paidByScheduleId.get(schedKey) || 0) + toNumber(payment.amount)
      );
    }
  }

  const rent_history = [];
  for (const schedule of schedules) {
    const tenancy = tenancyById.get(String(schedule.tenancy_id));
    if (!tenancy) continue;
    const unit = unitById.get(String(tenancy.unit_id));
    if (!unit) continue;
    const property = propertyById.get(String(unit.property_id));
    if (!property) continue;

    const schedId = String(schedule._id);
    const paid = paidByScheduleId.get(schedId) || 0;
    const meta = computePaymentMeta(schedule, paid, today);

    rent_history.push({
      rent_id: schedId,
      property_name: property.name,
      unit_name: unit.name,
      month: schedule.month,
      year: schedule.year,
      due_date: schedule.due_date,
      status: schedule.status,
      ...meta,
      payments: paymentsByScheduleId.get(schedId) || [],
    });
  }

  const summary = rent_history.reduce(
    (acc, rent) => ({
      total_rent: acc.total_rent + rent.amount,
      total_paid: acc.total_paid + rent.paid,
      total_pending: acc.total_pending + (isOutstandingStatus(rent.payment_status) ? rent.pending : 0),
    }),
    { total_rent: 0, total_paid: 0, total_pending: 0 }
  );

  const active_tenancies = [];
  for (const tenancy of tenancies) {
    if (!tenancy.is_active) continue;
    const unit = unitById.get(String(tenancy.unit_id));
    if (!unit) continue;
    const property = propertyById.get(String(unit.property_id));
    if (!property) continue;

    active_tenancies.push({
      property_id: String(property._id),
      property_name: property.name,
      property_address: property.address,
      property_lease_agreement: property.lease_agreement ?? null,
      unit_lease_agreement: unit.lease_agreement ?? null,
      lease_agreement: unit.lease_agreement ?? property.lease_agreement ?? null,
      unit_name: unit.name,
      move_in_date: tenancy.move_in_date,
      deposit: toNumber(tenancy.deposit),
    });
  }

  const active_tenancy = active_tenancies[0] || null;

  return { summary, rent_history, active_tenancy, active_tenancies };
};

module.exports = { getOwnerDashboard, getTenantDashboard };
