const { RentSchedule, Tenancy, User } = require("../../models");
const { sendReminder } = require("../../utils/email.service");
const { todayDateString, addDays } = require("../../utils/date");

const sendRentReminders = async () => {
  const reminderDate = addDays(todayDateString(), 2);

  const schedules = await RentSchedule.find({
    status: "pending",
    due_date: reminderDate,
  })
    .sort({ due_date: 1, _id: 1 })
    .lean();

  if (schedules.length === 0) {
    console.log("[REMINDER] Found 0 upcoming rent(s) due in 2 days");
    console.log("[REMINDER] Reminder job complete (0/0 sent)");
    return { dueCount: 0, sentCount: 0 };
  }

  const tenancyIds = [...new Set(schedules.map((s) => String(s.tenancy_id)))];
  const activeTenancies = await Tenancy.find({
    _id: { $in: tenancyIds },
    is_active: true,
  }).lean();

  const tenancyById = new Map(activeTenancies.map((t) => [String(t._id), t]));
  const tenantIds = [...new Set(activeTenancies.map((t) => String(t.tenant_id)))];
  const tenants = await User.find({ _id: { $in: tenantIds } }, { email: 1 }).lean();
  const tenantById = new Map(tenants.map((u) => [String(u._id), u]));

  const rows = [];
  for (const schedule of schedules) {
    const tenancy = tenancyById.get(String(schedule.tenancy_id));
    if (!tenancy) continue;
    const tenant = tenantById.get(String(tenancy.tenant_id));
    if (!tenant || !tenant.email) continue;
    rows.push({
      email: tenant.email,
      amount: schedule.amount,
      due_date: schedule.due_date,
    });
  }

  console.log(`[REMINDER] Found ${rows.length} upcoming rent(s) due in 2 days`);

  let sentCount = 0;
  for (const row of rows) {
    const sent = await sendReminder(row.email, row.amount, row.due_date);
    if (sent) {
      sentCount += 1;
    }
  }

  console.log(`[REMINDER] Reminder job complete (${sentCount}/${rows.length} sent)`);
  return { dueCount: rows.length, sentCount };
};

module.exports = { sendRentReminders };
