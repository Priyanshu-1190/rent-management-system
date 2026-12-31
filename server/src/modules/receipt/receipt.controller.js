const { getReceiptPayment, generateReceipt } = require("./receipt.service");
const { isValidObjectId } = require("../../utils/mongo");

const downloadReceipt = async (req, res, next) => {
  try {
    const paymentId = req.params.id;

    if (!isValidObjectId(paymentId)) {
      return res.status(400).json({ error: "Valid payment id is required" });
    }

    if (!["owner", "tenant"].includes(req.user.role)) {
      return res.status(403).json({ error: "Access denied" });
    }

    const payment = await getReceiptPayment(paymentId, req.user);

    if (!payment) {
      return res.status(404).json({ error: "Receipt not found" });
    }

    return generateReceipt(payment, res);
  } catch (error) {
    return next(error);
  }
};

module.exports = { downloadReceipt };
