const {
  generateMonthlyRent,
  addPayment,
  assertOwnerOfTenancy,
  assertOwnerOfRentSchedule,
} = require("./rent.service");

const createRent = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Only owners can generate rent schedules" });
    }

    const { tenancy_id, month, year } = req.body;
    await assertOwnerOfTenancy(req.user.id, tenancy_id);
    const rent = await generateMonthlyRent(tenancy_id, month, year);
    return res.status(201).json(rent);
  } catch (error) {
    return next(error);
  }
};

const payRent = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Only owners can log rent payments" });
    }

    await assertOwnerOfRentSchedule(req.user.id, req.params.id);
    const result = await addPayment(req.params.id, req.body);
    return res.json(result);
  } catch (error) {
    return next(error);
  }
};

module.exports = { createRent, payRent };
