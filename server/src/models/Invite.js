const mongoose = require("mongoose");

const inviteSchema = new mongoose.Schema(
  {
    owner_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenant_email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 100,
    },
    unit_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Unit",
      required: true,
      index: true,
    },
    deposit: { type: Number, default: 0 },
    // Stored as YYYY-MM-DD string so move-in dates never shift by timezone.
    move_in_date: { type: String, default: null },
    message: { type: String, default: null },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "expired"],
      default: "pending",
    },
    responded_at: { type: Date, default: null },
  },
  {
    collection: "invites",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

inviteSchema.index(
  { unit_id: 1 },
  {
    name: "invites_one_pending_unit_idx",
    unique: true,
    partialFilterExpression: { status: "pending" },
  }
);

module.exports = mongoose.models.Invite || mongoose.model("Invite", inviteSchema);
