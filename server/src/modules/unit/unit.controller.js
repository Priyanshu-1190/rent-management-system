const {
  getOwnerPropertyById,
  getUnitByNameAndPropertyId,
  createUnit,
  deleteOwnerUnit,
  getUnitsByProperty,
  updateOwnerUnit,
  getUnitById,
  getUnitDetails: getUnitDetailsSvc,
  updateUnitLeaseAgreement,
} = require("./unit.service");
const { isValidObjectId } = require("../../utils/mongo");
const cache = require("../../utils/cache.service");

const addUnit = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const propertyId = req.params.propertyId;
    if (!isValidObjectId(propertyId)) {
      return res.status(400).json({ error: "Valid propertyId is required" });
    }

    const { name, rent_amount, due_day, late_fee_percentage, grace_period_days, lease_agreement } =
      req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Unit name is required" });
    }

    if (rent_amount === undefined || Number(rent_amount) <= 0) {
      return res.status(400).json({ error: "Rent amount must be greater than 0" });
    }

    const safeDueDay = due_day != null ? Number(due_day) : 1;
    if (!Number.isInteger(safeDueDay) || safeDueDay < 1 || safeDueDay > 31) {
      return res.status(400).json({ error: "Due day must be between 1 and 31" });
    }

    const property = await getOwnerPropertyById(req.user.id, propertyId);
    if (!property) {
      return res.status(404).json({ error: "Property not found" });
    }

    const existingUnit = await getUnitByNameAndPropertyId(propertyId, String(name).trim());
    if (existingUnit) {
      return res.status(400).json({ error: "Unit already exists" });
    }

    const unit = await createUnit(propertyId, {
      name: String(name).trim(),
      rent_amount: Number(rent_amount),
      due_day: safeDueDay,
      late_fee_percentage: Number(late_fee_percentage || 0),
      grace_period_days: Number(grace_period_days || 0),
      lease_agreement: lease_agreement ? String(lease_agreement) : null,
    });

    cache.del(`available_units_owner_${req.user.id}`);

    return res.status(201).json(unit);
  } catch (error) {
    return next(error);
  }
};

const editUnit = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const unitId = req.params.unitId;
    if (!isValidObjectId(unitId)) {
      return res.status(400).json({ error: "Valid unit id is required" });
    }

    const { name, rent_amount, due_day, late_fee_percentage, grace_period_days } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Unit name is required" });
    }

    if (rent_amount === undefined || Number(rent_amount) <= 0) {
      return res.status(400).json({ error: "Rent amount must be greater than 0" });
    }

    const safeDueDay = due_day != null ? Number(due_day) : 1;
    if (!Number.isInteger(safeDueDay) || safeDueDay < 1 || safeDueDay > 31) {
      return res.status(400).json({ error: "Due day must be between 1 and 31" });
    }

    // Check if the unit exists and belongs to the authenticated owner before checking name conflicts
    const unit = await getUnitById(unitId);
    if (!unit) {
      return res.status(404).json({ error: "Unit not found" });
    }
    const propertyId = unit.property_id;

    const ownerProperty = await getOwnerPropertyById(req.user.id, propertyId);
    if (!ownerProperty) {
      return res.status(404).json({ error: "Unit not found or unauthorized" });
    }

    // Check for name conflict (if name is changed)
    const existingUnit = await getUnitByNameAndPropertyId(propertyId, String(name).trim());
    if (existingUnit && existingUnit.id !== unitId) {
      return res.status(400).json({ error: "Another unit with this name already exists" });
    }

    const updatedUnit = await updateOwnerUnit(req.user.id, unitId, {
      name: String(name).trim(),
      rent_amount: Number(rent_amount),
      due_day: safeDueDay,
      late_fee_percentage: Number(late_fee_percentage || 0),
      grace_period_days: Number(grace_period_days || 0),
    });

    if (!updatedUnit) {
      return res.status(404).json({ error: "Unit not found or unauthorized" });
    }

    cache.del(`available_units_owner_${req.user.id}`);

    return res.json(updatedUnit);
  } catch (error) {
    return next(error);
  }
};

const removeUnit = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const unitId = req.params.unitId;
    if (!isValidObjectId(unitId)) {
      return res.status(400).json({ error: "Valid unit id is required" });
    }

    const deleted = await deleteOwnerUnit(req.user.id, unitId);
    if (!deleted) {
      return res.status(404).json({ error: "Unit not found" });
    }

    cache.del(`available_units_owner_${req.user.id}`);

    return res.json({ message: "Unit deleted" });
  } catch (error) {
    return next(error);
  }
};

const listUnits = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const propertyId = req.params.propertyId;
    if (!isValidObjectId(propertyId)) {
      return res.status(400).json({ error: "Valid propertyId is required" });
    }

    const units = await getUnitsByProperty(req.user.id, propertyId);
    return res.json(units);
  } catch (error) {
    return next(error);
  }
};

const getUnitDetails = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const unitId = req.params.unitId;
    if (!isValidObjectId(unitId)) {
      return res.status(400).json({ error: "Valid unitId is required" });
    }

    const details = await getUnitDetailsSvc(req.user.id, unitId);
    if (!details) {
      return res.status(404).json({ error: "Unit not found" });
    }

    return res.json(details);
  } catch (error) {
    return next(error);
  }
};

const updateUnitLease = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const unitId = req.params.unitId;
    if (!isValidObjectId(unitId)) {
      return res.status(400).json({ error: "Valid unit id is required" });
    }

    const { lease_agreement } = req.body;
    const leaseText =
      lease_agreement !== undefined && lease_agreement !== null ? String(lease_agreement) : null;

    const updated = await updateUnitLeaseAgreement(req.user.id, unitId, leaseText);

    if (!updated) {
      return res.status(404).json({ error: "Unit not found" });
    }

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
};

module.exports = { addUnit, editUnit, removeUnit, listUnits, getUnitDetails, updateUnitLease };
