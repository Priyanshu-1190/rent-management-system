const {
  getOwnerUnitDetails,
  findTenantById,
  hasActiveTenancy,
  assignTenant,
  getTenantsByOwner,
  terminateTenancy,
} = require("./tenancy.service");
const { isValidObjectId } = require("../../utils/mongo");
const cache = require("../../utils/cache.service");

const createTenancy = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const tenantId = req.body.tenant_id;
    const unitId = req.body.unit_id;
    const deposit = req.body.deposit === undefined ? null : Number(req.body.deposit);
    const moveInDate = req.body.move_in_date;

    if (!isValidObjectId(tenantId)) {
      return res.status(400).json({ error: "Valid tenant_id is required" });
    }

    if (!isValidObjectId(unitId)) {
      return res.status(400).json({ error: "Valid unit_id is required" });
    }

    if (!moveInDate) {
      return res.status(400).json({ error: "move_in_date is required" });
    }

    if (deposit !== null && Number.isNaN(deposit)) {
      return res.status(400).json({ error: "Deposit must be a number" });
    }

    const ownerUnit = await getOwnerUnitDetails(req.user.id, unitId);
    if (!ownerUnit) {
      return res.status(404).json({ error: "Unit not found" });
    }

    const tenant = await findTenantById(tenantId);
    if (!tenant || tenant.role !== "tenant") {
      return res.status(400).json({ error: "Tenant user not found" });
    }

    if (await hasActiveTenancy(unitId)) {
      return res.status(409).json({ error: "Unit already has an active tenant" });
    }

    const tenancy = await assignTenant({
      tenant_id: tenantId,
      unit_id: unitId,
      move_in_date: moveInDate,
      deposit,
    });

    cache.del(`available_units_owner_${req.user.id}`);

    return res.status(201).json(tenancy);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "Unit already has an active tenant" });
    }

    return next(error);
  }
};

/**
 * GET /api/tenancies — Owner gets all tenants (active, past, and invited)
 */
const listTenants = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const tenants = await getTenantsByOwner(req.user.id);
    return res.json(tenants);
  } catch (error) {
    return next(error);
  }
};

const deleteTenancy = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const tenancyId = req.params.id;
    if (!isValidObjectId(tenancyId)) {
      return res.status(400).json({ error: "Valid tenancy ID is required" });
    }

    const tenancy = await terminateTenancy(req.user.id, tenancyId);
    if (!tenancy) {
      return res.status(404).json({ error: "Tenancy not found or access denied" });
    }

    cache.del(`available_units_owner_${req.user.id}`);

    return res.json({ message: "Tenant removed successfully", tenancy });
  } catch (error) {
    return next(error);
  }
};

module.exports = { createTenancy, listTenants, deleteTenancy };
