const mongoose = require("mongoose");

const rentScheduleSchema = new mongoose.Schema(
  {
    tenancy_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tenancy",
      required: true,
      index: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    amount: { type: Number, required: true },
    // Stored as YYYY-MM-DD string so due dates never shift by timezone.
    due_date: { type: String, default: null },
    late_fee: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending", "partial", "paid"],
      default: "pending",
    },
  },
  {
    collection: "rent_schedules",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

rentScheduleSchema.index({ tenancy_id: 1, month: 1, year: 1 }, { unique: true });

module.exports =
  mongoose.models.RentSchedule || mongoose.model("RentSchedule", rentScheduleSchema);
