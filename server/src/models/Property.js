const mongoose = require("mongoose");

const propertySchema = new mongoose.Schema(
  {
    owner_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, trim: true, maxlength: 100 },
    address: { type: String, required: true, trim: true },
    lease_agreement: { type: String, default: null },
  },
  {
    collection: "properties",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

module.exports = mongoose.models.Property || mongoose.model("Property", propertySchema);
