const bcrypt = require("bcrypt");
const { User } = require("../../models");
const { cascadeDeleteUser } = require("../../utils/cascade");
const { isValidObjectId, serializeDoc } = require("../../utils/mongo");

const registerUser = async ({ name, email, password, role }) => {
  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await User.create({
    name,
    email: String(email).toLowerCase().trim(),
    password: hashedPassword,
    role,
  });

  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
  };
};

const findUserByEmail = async (email) => {
  if (!email) return null;
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).lean();
  return serializeDoc(user);
};

const deleteUserById = async (userId) => {
  if (!isValidObjectId(userId)) return;
  await cascadeDeleteUser(userId);
};

module.exports = { registerUser, findUserByEmail, deleteUserById };
