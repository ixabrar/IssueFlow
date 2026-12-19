const fs = require('fs');
const { execSync } = require('child_process');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

/**
 * Prefer a `mongod` already installed on this machine so the suite never
 * has to download a ~80 MB binary on first run. When nothing is found on
 * PATH we simply omit the override and let mongodb-memory-server download
 * one, which keeps `npm test` working on a clean machine.
 */
function detectSystemBinary() {
  if (process.env.MONGOMS_SYSTEM_BINARY) return process.env.MONGOMS_SYSTEM_BINARY;

  try {
    const command = process.platform === 'win32' ? 'where mongod' : 'which mongod';
    const candidates = execSync(command, { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (found) return found;
  } catch (_err) {
    // mongod is not on PATH - fall through to the download path.
  }

  return undefined;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'issueflow-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';

  const binary = detectSystemBinary();
  if (binary) process.env.MONGOMS_SYSTEM_BINARY = binary;

  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('issueflow_test'));
}, 180000);

// Each test starts from an empty database so tests stay order-independent.
afterEach(async () => {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
