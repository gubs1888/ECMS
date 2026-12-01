require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { runMigrations } = require('./run');

async function seedAdmin() {
  const required = ['ADMIN_USER_ID', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ADMIN_FIRST_NAME', 'ADMIN_LAST_NAME'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Set these environment variables to provision an administrator: ${missing.join(', ')}`);
  }
  if (process.env.ADMIN_PASSWORD.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }
  if (
    process.env.ADMIN_EMAIL.trim().toLowerCase() === 'admin@ecms.local' ||
    process.env.ADMIN_PASSWORD === 'Admin@123' ||
    /example|placeholder|change-this/i.test(process.env.ADMIN_PASSWORD)
  ) {
    throw new Error('Replace example/default administrator values with institution-controlled credentials.');
  }
  // Run migrations first
  await runMigrations();

  const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const firstName = process.env.ADMIN_FIRST_NAME.trim();
  const lastName = process.env.ADMIN_LAST_NAME.trim();

  // Check if admin already exists
  const existing = await db.prepare('SELECT id FROM users WHERE email = ? OR user_id = ?').get(email, process.env.ADMIN_USER_ID);
  if (existing) {
    console.log('Admin user already exists. Skipping.');
    return;
  }

  const salt = await bcrypt.genSalt(12);
  const passwordHash = await bcrypt.hash(password, salt);

  await db.prepare(`
    INSERT INTO users (user_id, email, password_hash, role, first_name, last_name)
    VALUES (?, ?, ?, 'admin', ?, ?)
  `).run(process.env.ADMIN_USER_ID, email, passwordHash, firstName, lastName);

  console.log('Admin user created successfully.');
}

if (require.main === module) {
  seedAdmin().catch((err) => {
    console.error('Failed to provision administrator:', err.message);
    process.exitCode = 1;
  }).finally(() => db.close());
}

module.exports = { seedAdmin };
