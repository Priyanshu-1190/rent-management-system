const mongoose = require("mongoose");

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

const isValidObjectId = (value) => {
  if (!value) return false;
  if (value instanceof mongoose.Types.ObjectId) return true;
  if (typeof value !== "string") return false;
  return OBJECT_ID_REGEX.test(value);
};

const toObjectId = (value) => new mongoose.Types.ObjectId(String(value));

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const serializeValue = (val) => {
  if (val instanceof mongoose.Types.ObjectId) {
    return val.toString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  return val;
};

const serializeDoc = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  const result = {};

  if (plain._id !== undefined) {
    result.id = String(plain._id);
  }

  for (const [key, value] of Object.entries(plain)) {
    if (key === "_id" || key === "__v") continue;
    result[key] = serializeValue(value);
  }

  return result;
};

module.exports = {
  OBJECT_ID_REGEX,
  isValidObjectId,
  toObjectId,
  escapeRegex,
  serializeDoc,
};
