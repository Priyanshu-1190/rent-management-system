const mongoose = require("mongoose");

const tenancySchema = new mongoose.Schema(
  {
    tenant_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    unit_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Unit",
      required: true,
      index: true,
    },
    // Stored as YYYY-MM-DD strings so tenancy dates never shift by timezone.
    move_in_date: { type: String, default: null },
    move_out_date: { type: String, default: null },
    deposit: { type: Number, default: null },
    is_active: { type: Boolean, default: true },
  },
  {
    collection: "tenancies",
  }
);

tenancySchema.index(
  { unit_id: 1 },
  {
    name: "tenancies_one_active_unit_idx",
    unique: true,
    partialFilterExpression: { is_active: true },
  }
);

module.exports = mongoose.models.Tenancy || mongoose.model("Tenancy", tenancySchema);
