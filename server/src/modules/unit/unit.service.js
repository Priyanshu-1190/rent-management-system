const { Property, Unit, Tenancy, User } = require("../../models");
const { cascadeDeleteUnits } = require("../../utils/cascade");
const { isValidObjectId, escapeRegex, serializeDoc } = require("../../utils/mongo");

const getOwnerPropertyById = async (ownerId, propertyId) => {
  if (!isValidObjectId(propertyId)) return null;
  const property = await Property.findOne({ _id: propertyId, owner_id: ownerId }).lean();
  return serializeDoc(property);
};

const getUnitByNameAndPropertyId = async (propertyId, name) => {
  if (!isValidObjectId(propertyId)) return null;
  const unit = await Unit.findOne({
    property_id: propertyId,
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") },
  }).lean();
  return serializeDoc(unit);
};

const createUnit = async (propertyId, data) => {
  const unit = await Unit.create({
    property_id: propertyId,
    name: data.name,
    rent_amount: data.rent_amount,
    due_day: data.due_day,
    late_fee_percentage: data.late_fee_percentage || 0,
    grace_period_days: data.grace_period_days || 0,
    lease_agreement: data.lease_agreement || null,
  });

  return serializeDoc(unit);
};

const deleteOwnerUnit = async (ownerId, unitId) => {
  if (!isValidObjectId(unitId)) return null;

  const unit = await Unit.findById(unitId, { _id: 1, property_id: 1 }).lean();
  if (!unit) return null;

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();
  if (!property) return null;

  await cascadeDeleteUnits([unit._id]);
  return { id: String(unit._id) };
};

const getUnitsByProperty = async (ownerId, propertyId) => {
  if (!isValidObjectId(propertyId)) return [];

  const property = await Property.findOne({ _id: propertyId, owner_id: ownerId }).lean();
  if (!property) return [];

  const units = await Unit.find({ property_id: property._id })
    .sort({ created_at: -1, _id: -1 })
    .lean();

  if (units.length === 0) return [];

  const unitIds = units.map((u) => u._id);
  const activeTenancies = await Tenancy.find({
    unit_id: { $in: unitIds },
    is_active: true,
  }).lean();

  const tenancyByUnitId = new Map(activeTenancies.map((t) => [String(t.unit_id), t]));
  const tenantIds = [...new Set(activeTenancies.map((t) => String(t.tenant_id)))];
  const tenants = tenantIds.length
    ? await User.find({ _id: { $in: tenantIds } }, { name: 1, email: 1 }).lean()
    : [];
  const tenantById = new Map(tenants.map((usr) => [String(usr._id), usr]));

  return units.map((u) => {
    const tenancy = tenancyByUnitId.get(String(u._id)) || null;
    const tenant = tenancy ? tenantById.get(String(tenancy.tenant_id)) || null : null;

    return {
      ...serializeDoc(u),
      unit_lease_agreement: u.lease_agreement ?? null,
      property_name: property.name,
      property_lease_agreement: property.lease_agreement ?? null,
      tenancy_id: tenancy ? String(tenancy._id) : null,
      move_in_date: tenancy ? tenancy.move_in_date : null,
      deposit: tenancy ? tenancy.deposit : null,
      is_active: tenancy ? tenancy.is_active : null,
      tenant_id: tenant ? String(tenant._id) : null,
      tenant_name: tenant ? tenant.name : null,
      tenant_email: tenant ? tenant.email : null,
    };
  });
};

const getUnitDetails = async (ownerId, unitId) => {
  if (!isValidObjectId(unitId)) return null;

  const unit = await Unit.findById(unitId).lean();
  if (!unit) return null;

  const property = await Property.findOne({ _id: unit.property_id, owner_id: ownerId }).lean();
  if (!property) return null;

  const tenancy = await Tenancy.findOne({ unit_id: unit._id, is_active: true }).lean();
  const tenant = tenancy
    ? await User.findById(tenancy.tenant_id, { name: 1, email: 1 }).lean()
    : null;

  return {
    unit_id: String(unit._id),
    unit_name: unit.name,
    rent_amount: unit.rent_amount,
    due_day: unit.due_day,
    late_fee_percentage: unit.late_fee_percentage,
    grace_period_days: unit.grace_period_days,
    unit_lease_agreement: unit.lease_agreement ?? null,
    property_id: String(property._id),
    property_name: property.name,
    property_lease_agreement: property.lease_agreement ?? null,
    tenancy_id: tenancy ? String(tenancy._id) : null,
    move_in_date: tenancy ? tenancy.move_in_date : null,
    deposit: tenancy ? tenancy.deposit : null,
    is_active: tenancy ? tenancy.is_active : null,
    tenant_id: tenant ? String(tenant._id) : null,
    tenant_name: tenant ? tenant.name : null,
    tenant_email: tenant ? tenant.email : null,
  };
};

const getUnitById = async (unitId) => {
  if (!isValidObjectId(unitId)) return null;
  const unit = await Unit.findById(unitId).lean();
  return serializeDoc(unit);
};

const updateOwnerUnit = async (ownerId, unitId, data) => {
  if (!isValidObjectId(unitId)) return null;

  const unit = await Unit.findById(unitId, { _id: 1, property_id: 1 }).lean();
  if (!unit) return null;

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();
  if (!property) return null;

  const updated = await Unit.findByIdAndUpdate(
    unit._id,
    {
      $set: {
        name: data.name,
        rent_amount: data.rent_amount,
        due_day: data.due_day,
        late_fee_percentage: data.late_fee_percentage || 0,
        grace_period_days: data.grace_period_days || 0,
      },
    },
    { returnDocument: "after", runValidators: true }
  ).lean();

  return serializeDoc(updated);
};

const updateUnitLeaseAgreement = async (ownerId, unitId, leaseAgreement) => {
  if (!isValidObjectId(unitId)) return null;

  const unit = await Unit.findById(unitId, { _id: 1, property_id: 1 }).lean();
  if (!unit) return null;

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();
  if (!property) return null;

  const updated = await Unit.findByIdAndUpdate(
    unit._id,
    { $set: { lease_agreement: leaseAgreement } },
    { returnDocument: "after", runValidators: true }
  ).lean();

  return serializeDoc(updated);
};

module.exports = {
  getOwnerPropertyById,
  getUnitByNameAndPropertyId,
  createUnit,
  deleteOwnerUnit,
  getUnitsByProperty,
  updateOwnerUnit,
  getUnitById,
  getUnitDetails,
  updateUnitLeaseAgreement,
};
