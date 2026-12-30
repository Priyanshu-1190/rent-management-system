const { Property, PropertyImage } = require("../../models");
const { cascadeDeleteProperties } = require("../../utils/cascade");
const { isValidObjectId, serializeDoc } = require("../../utils/mongo");

const createProperty = async (ownerId, data) => {
  const property = await Property.create({
    owner_id: ownerId,
    name: data.name,
    address: data.address,
    lease_agreement: data.lease_agreement || null,
  });

  return serializeDoc(property);
};

const getOwnerProperties = async (ownerId) => {
  const properties = await Property.find({ owner_id: ownerId })
    .sort({ created_at: -1, _id: -1 })
    .lean();

  if (properties.length === 0) return [];

  const propertyIds = properties.map((p) => p._id);
  const images = await PropertyImage.find({ property_id: { $in: propertyIds } })
    .sort({ _id: 1 })
    .lean();

  const imagesByPropertyId = new Map();
  for (const img of images) {
    const key = String(img.property_id);
    if (!imagesByPropertyId.has(key)) imagesByPropertyId.set(key, []);
    imagesByPropertyId.get(key).push({
      id: String(img._id),
      image_path: img.image_path,
    });
  }

  return properties.map((p) => ({
    ...serializeDoc(p),
    images: imagesByPropertyId.get(String(p._id)) || [],
  }));
};

const deleteOwnerProperty = async (ownerId, propertyId) => {
  if (!isValidObjectId(propertyId)) return null;

  const property = await Property.findOne(
    { _id: propertyId, owner_id: ownerId },
    { _id: 1 }
  ).lean();

  if (!property) return null;

  await cascadeDeleteProperties([property._id]);
  return { id: String(property._id) };
};

const updateOwnerProperty = async (ownerId, propertyId, data) => {
  if (!isValidObjectId(propertyId)) return null;

  const updated = await Property.findOneAndUpdate(
    { _id: propertyId, owner_id: ownerId },
    { $set: { name: data.name, address: data.address } },
    { returnDocument: "after", runValidators: true }
  ).lean();

  return serializeDoc(updated);
};

const updatePropertyLeaseAgreement = async (ownerId, propertyId, leaseAgreement) => {
  if (!isValidObjectId(propertyId)) return null;

  const updated = await Property.findOneAndUpdate(
    { _id: propertyId, owner_id: ownerId },
    { $set: { lease_agreement: leaseAgreement } },
    { returnDocument: "after", runValidators: true }
  ).lean();

  return serializeDoc(updated);
};

const addPropertyImage = async (propertyId, imagePath) => {
  const image = await PropertyImage.create({
    property_id: propertyId,
    image_path: imagePath,
  });

  return serializeDoc(image);
};

const deletePropertyImage = async (ownerId, imageId) => {
  if (!isValidObjectId(imageId)) return null;

  const image = await PropertyImage.findById(imageId).lean();
  if (!image) return null;

  const ownerProperty = await Property.findOne(
    { _id: image.property_id, owner_id: ownerId },
    { _id: 1 }
  ).lean();

  if (!ownerProperty) return null;

  await PropertyImage.deleteOne({ _id: image._id });
  return serializeDoc(image);
};

const getPropertyImages = async (propertyId) => {
  if (!isValidObjectId(propertyId)) return [];

  const images = await PropertyImage.find({ property_id: propertyId })
    .sort({ _id: 1 })
    .lean();

  return images.map(serializeDoc);
};

module.exports = {
  createProperty,
  getOwnerProperties,
  deleteOwnerProperty,
  updateOwnerProperty,
  updatePropertyLeaseAgreement,
  addPropertyImage,
  deletePropertyImage,
  getPropertyImages,
};
