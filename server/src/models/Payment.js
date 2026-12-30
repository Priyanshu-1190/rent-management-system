const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    rent_schedule_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RentSchedule",
      required: true,
      index: true,
    },
    amount: { type: Number, required: true },
    payment_date: { type: Date, default: Date.now },
    payment_method: { type: String, default: null, maxlength: 50 },
    transaction_id: { type: String, default: null, maxlength: 255 },
    status: { type: String, default: "success", maxlength: 20 },
  },
  {
    collection: "payments",
  }
);

module.exports = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
