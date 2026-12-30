const { Invite, Unit, Property, User, Tenancy } = require("../../models");
const { supportsTransactions, runWithOptionalTransaction } = require("../../config/db");
const { isValidObjectId, serializeDoc } = require("../../utils/mongo");

/**
 * Create a new invite from an owner to a tenant email for a specific unit.
 */
const createInvite = async ({ owner_id, tenant_email, unit_id, deposit, move_in_date, message }) => {
  const invite = await Invite.create({
    owner_id,
    tenant_email: String(tenant_email).toLowerCase().trim(),
    unit_id,
    deposit: deposit || 0,
    move_in_date: move_in_date || null,
    message: message || null,
  });
  return serializeDoc(invite);
};

/**
 * List all invites sent by a specific owner.
 */
const getInvitesByOwner = async (ownerId) => {
  const invites = await Invite.find({ owner_id: ownerId })
    .sort({ created_at: -1 })
    .lean();

  if (invites.length === 0) return [];

  const unitIds = [...new Set(invites.map((i) => String(i.unit_id)))];
  const units = await Unit.find({ _id: { $in: unitIds } }, { name: 1, property_id: 1 }).lean();
  const unitById = new Map(units.map((u) => [String(u._id), u]));

  const propertyIds = [...new Set(units.map((u) => String(u.property_id)))];
  const properties = await Property.find({ _id: { $in: propertyIds } }, { name: 1 }).lean();
  const propertyById = new Map(properties.map((p) => [String(p._id), p]));

  return invites.map((inv) => {
    const unit = unitById.get(String(inv.unit_id));
    const property = unit ? propertyById.get(String(unit.property_id)) : null;

    return {
      ...serializeDoc(inv),
      unit_name: unit ? unit.name : null,
      property_name: property ? property.name : null,
    };
  });
};

/**
 * List all invites for a tenant (matched by email).
 */
const getInvitesForTenant = async (tenantEmail) => {
  const invites = await Invite.find({
    tenant_email: String(tenantEmail).toLowerCase().trim(),
  })
    .sort({ created_at: -1 })
    .lean();

  if (invites.length === 0) return [];

  const unitIds = [...new Set(invites.map((i) => String(i.unit_id)))];
  const ownerIds = [...new Set(invites.map((i) => String(i.owner_id)))];

  const [units, owners] = await Promise.all([
    Unit.find({ _id: { $in: unitIds } }, { name: 1, rent_amount: 1, property_id: 1 }).lean(),
    User.find({ _id: { $in: ownerIds } }, { name: 1, email: 1 }).lean(),
  ]);

  const unitById = new Map(units.map((u) => [String(u._id), u]));
  const ownerById = new Map(owners.map((o) => [String(o._id), o]));

  const propertyIds = [...new Set(units.map((u) => String(u.property_id)))];
  const properties = await Property.find(
    { _id: { $in: propertyIds } },
    { name: 1, address: 1 }
  ).lean();
  const propertyById = new Map(properties.map((p) => [String(p._id), p]));

  return invites.map((inv) => {
    const unit = unitById.get(String(inv.unit_id));
    const property = unit ? propertyById.get(String(unit.property_id)) : null;
    const owner = ownerById.get(String(inv.owner_id));

    return {
      id: String(inv._id),
      unit_id: String(inv.unit_id),
      deposit: inv.deposit,
      move_in_date: inv.move_in_date,
      message: inv.message,
      status: inv.status,
      created_at: inv.created_at,
      unit_name: unit ? unit.name : null,
      rent_amount: unit ? unit.rent_amount : null,
      property_name: property ? property.name : null,
      property_address: property ? property.address : null,
      owner_name: owner ? owner.name : null,
      owner_email: owner ? owner.email : null,
    };
  });
};

/**
 * Get a single invite by ID.
 */
const getInviteById = async (inviteId) => {
  if (!isValidObjectId(inviteId)) return null;

  const invite = await Invite.findById(inviteId).lean();
  if (!invite) return null;

  const unit = await Unit.findById(invite.unit_id, { name: 1, property_id: 1 }).lean();
  const property = unit
    ? await Property.findById(unit.property_id, { name: 1 }).lean()
    : null;

  return {
    ...serializeDoc(invite),
    unit_name: unit ? unit.name : null,
    property_name: property ? property.name : null,
    property_id: property ? String(property._id) : null,
  };
};

/**
 * Respond to an invite (accept or decline).
 */
const respondToInvite = async (inviteId, status) => {
  if (!isValidObjectId(inviteId)) return null;

  const updated = await Invite.findOneAndUpdate(
    { _id: inviteId, status: "pending" },
    { $set: { status, responded_at: new Date() } },
    { returnDocument: "after" }
  ).lean();

  return serializeDoc(updated);
};

/**
 * Check if a unit already has an active tenancy.
 */
const unitHasActiveTenancy = async (unitId) => {
  if (!isValidObjectId(unitId)) return false;
  const existing = await Tenancy.findOne({ unit_id: unitId, is_active: true }, { _id: 1 }).lean();
  return Boolean(existing);
};

/**
 * Create a tenancy from an accepted invite (transactional when supported,
 * with atomic status transition + compensating rollback on standalone MongoDB).
 */
const acceptInviteAndCreateTenancy = async (invite, tenantId) => {
  const canTransact = await supportsTransactions();

  if (canTransact) {
    return runWithOptionalTransaction(async (session) => {
      const opts = session ? { session } : {};
      const updatedInvite = await Invite.findOneAndUpdate(
        { _id: invite.id, status: "pending" },
        { $set: { status: "accepted", responded_at: new Date() } },
        { ...opts, returnDocument: "after" }
      ).lean();

      if (!updatedInvite) {
        const error = new Error("Invite is no longer pending");
        error.status = 400;
        throw error;
      }

      const [tenancy] = await Tenancy.create(
        [
          {
            tenant_id: tenantId,
            unit_id: invite.unit_id,
            move_in_date: invite.move_in_date,
            deposit: invite.deposit,
            is_active: true,
          },
        ],
        opts
      );

      return serializeDoc(tenancy);
    });
  }

  const updatedInvite = await Invite.findOneAndUpdate(
    { _id: invite.id, status: "pending" },
    { $set: { status: "accepted", responded_at: new Date() } },
    { returnDocument: "after" }
  ).lean();

  if (!updatedInvite) {
    const error = new Error("Invite is no longer pending");
    error.status = 400;
    throw error;
  }

  try {
    const tenancy = await Tenancy.create({
      tenant_id: tenantId,
      unit_id: invite.unit_id,
      move_in_date: invite.move_in_date,
      deposit: invite.deposit,
      is_active: true,
    });

    return serializeDoc(tenancy);
  } catch (error) {
    await Invite.updateOne(
      { _id: invite.id },
      { $set: { status: "pending", responded_at: null } }
    ).catch(() => {});
    throw error;
  }
};

/**
 * Cancel (delete) a pending invite — owner only.
 */
const cancelInvite = async (inviteId, ownerId) => {
  if (!isValidObjectId(inviteId)) return null;

  const deleted = await Invite.findOneAndDelete({
    _id: inviteId,
    owner_id: ownerId,
    status: "pending",
  }).lean();

  return deleted ? { id: String(deleted._id) } : null;
};

/**
 * Get available (unoccupied) units for an owner to invite tenants to.
 */
const getAvailableUnitsForOwner = async (ownerId) => {
  const properties = await Property.find({ owner_id: ownerId }, { name: 1 }).lean();
  if (properties.length === 0) return [];

  const propertyById = new Map(properties.map((p) => [String(p._id), p]));
  const propertyIds = properties.map((p) => p._id);

  const units = await Unit.find(
    { property_id: { $in: propertyIds } },
    { name: 1, rent_amount: 1, property_id: 1 }
  ).lean();
  if (units.length === 0) return [];

  const unitIds = units.map((u) => u._id);

  const [activeTenancies, pendingInvites] = await Promise.all([
    Tenancy.find({ unit_id: { $in: unitIds }, is_active: true }, { unit_id: 1 }).lean(),
    Invite.find({ unit_id: { $in: unitIds }, status: "pending" }, { unit_id: 1 }).lean(),
  ]);

  const occupiedUnitIds = new Set(activeTenancies.map((t) => String(t.unit_id)));
  const invitedUnitIds = new Set(pendingInvites.map((i) => String(i.unit_id)));

  const available = units
    .filter((u) => !occupiedUnitIds.has(String(u._id)) && !invitedUnitIds.has(String(u._id)))
    .map((u) => {
      const property = propertyById.get(String(u.property_id));
      return {
        id: String(u._id),
        name: u.name,
        rent_amount: u.rent_amount,
        property_name: property ? property.name : null,
        property_id: String(u.property_id),
      };
    });

  available.sort((a, b) => {
    const propCmp = String(a.property_name || "").localeCompare(String(b.property_name || ""));
    if (propCmp !== 0) return propCmp;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  return available;
};

module.exports = {
  createInvite,
  getInvitesByOwner,
  getInvitesForTenant,
  getInviteById,
  respondToInvite,
  unitHasActiveTenancy,
  acceptInviteAndCreateTenancy,
  cancelInvite,
  getAvailableUnitsForOwner,
};
