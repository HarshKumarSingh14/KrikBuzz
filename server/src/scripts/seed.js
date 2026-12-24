const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const env = require('../config/env');
const { connectDB } = require('../config/db');
const User = require('../models/User');
const { ensureDemoMatch } = require('../services/simulator');

const BCRYPT_ROUNDS = 10;

async function upsertUser({ email, password, name, role }) {
  if (!email || !password) {
    throw new Error(`Missing seed credentials for role "${role}". Check .env variables.`);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = await User.findOneAndUpdate(
    { email: normalizedEmail },
    {
      email: normalizedEmail,
      passwordHash,
      name: name.trim(),
      role,
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    }
  );

  return user;
}

async function seed() {
  await connectDB();

  const admin = await upsertUser({
    email: env.seed.adminEmail,
    password: env.seed.adminPassword,
    name: env.seed.adminName,
    role: 'admin',
  });

  const fan = await upsertUser({
    email: env.seed.fanEmail,
    password: env.seed.fanPassword,
    name: env.seed.fanName,
    role: 'fan',
  });

  const demoMatch = await ensureDemoMatch();

  console.log('Seed completed:');
  console.log(`- Admin: ${admin.email} (role: ${admin.role})`);
  console.log(`- Fan:   ${fan.email} (role: ${fan.role})`);
  console.log(`- Match: ${demoMatch.matchId} (${demoMatch.title})`);

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
