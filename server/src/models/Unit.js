const mongoose = require("mongoose");

const unitSchema = new mongoose.Schema(
  {
    property_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    rent_amount: { type: Number, required: true },
    due_day: { type: Number, min: 1, max: 31, default: 1 },
    late_fee_percentage: { type: Number, default: 0 },
    grace_period_days: { type: Number, default: 0 },
    lease_agreement: { type: String, default: null },
  },
  {
    collection: "units",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

unitSchema.index(
  { property_id: 1, name: 1 },
  { unique: true, collation: { locale: "en", strength: 2 } }
);

module.exports = mongoose.models.Unit || mongoose.model("Unit", unitSchema);
