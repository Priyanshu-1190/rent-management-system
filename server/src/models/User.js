const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 100,
    },
    password: { type: String, required: true },
    role: { type: String, required: true, enum: ["owner", "tenant"] },
  },
  {
    collection: "users",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
