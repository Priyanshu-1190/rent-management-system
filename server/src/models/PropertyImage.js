const mongoose = require("mongoose");

const propertyImageSchema = new mongoose.Schema(
  {
    property_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
      index: true,
    },
    image_path: { type: String, required: true },
  },
  {
    collection: "property_images",
    timestamps: { createdAt: "created_at", updatedAt: false },
  }
);

module.exports =
  mongoose.models.PropertyImage || mongoose.model("PropertyImage", propertyImageSchema);
