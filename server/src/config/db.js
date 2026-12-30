const mongoose = require("mongoose");
require("dotenv").config();

let cachedSupportsTransactions = null;

mongoose.connection.on("disconnected", () => {
  cachedSupportsTransactions = null;
});

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Missing required environment variable: MONGODB_URI");
  }

  await mongoose.connect(uri, {
    autoIndex: true,
  });

  console.log("[DB] Connected to MongoDB");
  return mongoose.connection;
};

const supportsTransactions = async () => {
  if (cachedSupportsTransactions !== null) {
    return cachedSupportsTransactions;
  }

  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    cachedSupportsTransactions = Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch {
    cachedSupportsTransactions = false;
  }

  return cachedSupportsTransactions;
};

/**
 * Run work inside a MongoDB multi-document transaction when supported
 * (replica sets, Atlas, mongos). On standalone MongoDB instances, runs
 * without a session so callers can pair it with compensating rollback logic.
 */
const runWithOptionalTransaction = async (work) => {
  const canTransact = await supportsTransactions();
  if (!canTransact) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

module.exports = {
  mongoose,
  connectDB,
  supportsTransactions,
  runWithOptionalTransaction,
};
