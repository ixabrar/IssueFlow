const mongoose = require('mongoose');

/**
 * Opens the Mongoose connection.
 *
 * @param {string} [uri] - Falls back to MONGO_URI from the environment.
 * @returns {Promise<typeof mongoose.connection>}
 */
async function connectDB(uri) {
  const target = uri || process.env.MONGO_URI;
  if (!target) throw new Error('No MongoDB connection string provided (set MONGO_URI)');

  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(target, { serverSelectionTimeoutMS: 10000 });
  return conn.connection;
}

/** Closes the connection if one is open. Safe to call twice. */
async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
