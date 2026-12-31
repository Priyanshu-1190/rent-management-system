const { getOwnerDashboard, getTenantDashboard } = require("./dashboard.service");

const ownerDashboard = async (req, res, next) => {
  try {
    if (req.user.role !== "owner") {
      return res.status(403).json({ error: "Access denied" });
    }

    const data = await getOwnerDashboard(req.user.id);
    return res.json(data);
  } catch (error) {
    return next(error);
  }
};

const tenantDashboard = async (req, res, next) => {
  try {
    if (req.user.role !== "tenant") {
      return res.status(403).json({ error: "Access denied" });
    }

    const data = await getTenantDashboard(req.user.id);
    return res.json(data);
  } catch (error) {
    return next(error);
  }
};

module.exports = { ownerDashboard, tenantDashboard };
