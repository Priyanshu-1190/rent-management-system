const {
  User,
  Property,
  PropertyImage,
  Unit,
  Tenancy,
  RentSchedule,
  Payment,
  Invite,
} = require("../models");

const cascadeDeleteRentSchedules = async (rentScheduleIds) => {
  if (!rentScheduleIds || rentScheduleIds.length === 0) return;
  await Payment.deleteMany({ rent_schedule_id: { $in: rentScheduleIds } });
  await RentSchedule.deleteMany({ _id: { $in: rentScheduleIds } });
};

const cascadeDeleteTenancies = async (tenancyIds) => {
  if (!tenancyIds || tenancyIds.length === 0) return;
  const schedules = await RentSchedule.find(
    { tenancy_id: { $in: tenancyIds } },
    { _id: 1 }
  ).lean();
  await cascadeDeleteRentSchedules(schedules.map((s) => s._id));
  await Tenancy.deleteMany({ _id: { $in: tenancyIds } });
};

const cascadeDeleteUnits = async (unitIds) => {
  if (!unitIds || unitIds.length === 0) return;
  const tenancies = await Tenancy.find(
    { unit_id: { $in: unitIds } },
    { _id: 1 }
  ).lean();
  await cascadeDeleteTenancies(tenancies.map((t) => t._id));
  await Invite.deleteMany({ unit_id: { $in: unitIds } });
  await Unit.deleteMany({ _id: { $in: unitIds } });
};

const cascadeDeleteProperties = async (propertyIds) => {
  if (!propertyIds || propertyIds.length === 0) return;
  const units = await Unit.find(
    { property_id: { $in: propertyIds } },
    { _id: 1 }
  ).lean();
  await cascadeDeleteUnits(units.map((u) => u._id));
  await PropertyImage.deleteMany({ property_id: { $in: propertyIds } });
  await Property.deleteMany({ _id: { $in: propertyIds } });
};

const cascadeDeleteUser = async (userId) => {
  const properties = await Property.find({ owner_id: userId }, { _id: 1 }).lean();
  if (properties.length > 0) {
    await cascadeDeleteProperties(properties.map((p) => p._id));
  }
  await Invite.deleteMany({ owner_id: userId });

  const tenancies = await Tenancy.find({ tenant_id: userId }, { _id: 1 }).lean();
  if (tenancies.length > 0) {
    await cascadeDeleteTenancies(tenancies.map((t) => t._id));
  }

  await User.deleteOne({ _id: userId });
};

module.exports = {
  cascadeDeleteRentSchedules,
  cascadeDeleteTenancies,
  cascadeDeleteUnits,
  cascadeDeleteProperties,
  cascadeDeleteUser,
};
