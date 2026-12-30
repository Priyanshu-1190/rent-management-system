const { Property, Unit, Tenancy, User, Invite } = require("../../models");
const { isValidObjectId, serializeDoc } = require("../../utils/mongo");
const { todayDateString } = require("../../utils/date");

const getOwnerUnitDetails = async (ownerId, unitId) => {
  if (!isValidObjectId(unitId)) return null;

  const unit = await Unit.findById(unitId, { _id: 1, property_id: 1 }).lean();
  if (!unit) return null;

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1, owner_id: 1 }
  ).lean();
  if (!property) return null;

  return {
    unit_id: String(unit._id),
    property_id: String(property._id),
    owner_id: String(property.owner_id),
  };
};

const findTenantById = async (tenantId) => {
  if (!isValidObjectId(tenantId)) return null;
  const user = await User.findById(tenantId, { role: 1 }).lean();
  return user ? { id: String(user._id), role: user.role } : null;
};

const hasActiveTenancy = async (unitId) => {
  if (!isValidObjectId(unitId)) return false;
  const existing = await Tenancy.findOne({ unit_id: unitId, is_active: true }, { _id: 1 }).lean();
  return Boolean(existing);
};

const assignTenant = async (data) => {
  const tenancy = await Tenancy.create({
    tenant_id: data.tenant_id,
    unit_id: data.unit_id,
    move_in_date: data.move_in_date,
    deposit: data.deposit,
    is_active: true,
  });

  return serializeDoc(tenancy);
};

/**
 * Get all tenants for an owner with their status (active, past, invited)
 */
const getTenantsByOwner = async (ownerId) => {
  const properties = await Property.find({ owner_id: ownerId }, { name: 1 }).lean();
  if (properties.length === 0) return [];

  const propertyById = new Map(properties.map((p) => [String(p._id), p]));
  const propertyIds = properties.map((p) => p._id);

  const units = await Unit.find({ property_id: { $in: propertyIds } }, { property_id: 1, name: 1 }).lean();
  if (units.length === 0) return [];

  const unitById = new Map(units.map((u) => [String(u._id), u]));
  const unitIds = units.map((u) => u._id);

  const [tenancies, pendingInvites] = await Promise.all([
    Tenancy.find({ unit_id: { $in: unitIds } }).lean(),
    Invite.find({ unit_id: { $in: unitIds }, status: "pending" }).lean(),
  ]);

  const tenantIds = [...new Set(tenancies.map((t) => String(t.tenant_id)))];
  const users = tenantIds.length
    ? await User.find({ _id: { $in: tenantIds } }, { name: 1, email: 1 }).lean()
    : [];
  const userById = new Map(users.map((u) => [String(u._id), u]));

  const records = [];

  for (const t of tenancies) {
    const unit = unitById.get(String(t.unit_id));
    if (!unit) continue;
    const property = propertyById.get(String(unit.property_id));
    const user = userById.get(String(t.tenant_id));
    if (!property || !user) continue;

    records.push({
      type: "tenant",
      tenant_id: String(user._id),
      name: user.name,
      email: user.email,
      property_name: property.name,
      unit_name: unit.name,
      move_in_date: t.move_in_date || null,
      move_out_date: t.move_out_date || null,
      status: t.is_active ? "active" : "past",
      deposit: t.deposit ?? 0,
      tenancy_id: String(t._id),
    });
  }

  for (const inv of pendingInvites) {
    const unit = unitById.get(String(inv.unit_id));
    if (!unit) continue;
    const property = propertyById.get(String(unit.property_id));
    if (!property) continue;

    records.push({
      type: "invited",
      tenant_id: null,
      name: null,
      email: inv.tenant_email,
      property_name: property.name,
      unit_name: unit.name,
      move_in_date: inv.move_in_date || null,
      move_out_date: null,
      status: "invited",
      deposit: inv.deposit ?? 0,
      tenancy_id: String(inv._id),
    });
  }

  const statusOrder = { active: 1, past: 2, invited: 3 };
  const today = todayDateString();

  records.sort((a, b) => {
    const orderDiff = (statusOrder[a.status] || 4) - (statusOrder[b.status] || 4);
    if (orderDiff !== 0) return orderDiff;
    const dateA = a.move_in_date || today;
    const dateB = b.move_in_date || today;
    return dateB.localeCompare(dateA);
  });

  return records;
};

const terminateTenancy = async (ownerId, tenancyId) => {
  if (!isValidObjectId(tenancyId)) return null;

  const tenancy = await Tenancy.findById(tenancyId, { _id: 1, unit_id: 1 }).lean();
  if (!tenancy) return null;

  const unit = await Unit.findById(tenancy.unit_id, { _id: 1, property_id: 1 }).lean();
  if (!unit) return null;

  const property = await Property.findOne(
    { _id: unit.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();
  if (!property) return null;

  const updated = await Tenancy.findByIdAndUpdate(
    tenancy._id,
    { $set: { is_active: false, move_out_date: todayDateString() } },
    { returnDocument: "after" }
  ).lean();

  return serializeDoc(updated);
};

module.exports = {
  getOwnerUnitDetails,
  findTenantById,
  hasActiveTenancy,
  assignTenant,
  getTenantsByOwner,
  terminateTenancy,
};
