// Idempotent tenant backfill: safe to run on every deploy. It syncs the city's barangays,
// normalizes legacy role/status values, and gives every user and program a valid barangay
// reference so tenant filters never fall through to `null`.
//
// Usage: node scripts/migrate-saas-tenants.js
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const Barangay = require('../models/Barangay');
const User = require('../models/User');
const AidProgram = require('../models/AidProgram');
const Application = require('../models/Application');
const { syncSurigaoBarangays } = require('../utils/syncBarangays');

const DEFAULT_BARANGAY = 'Washington';

// Re-points every document whose barangay is missing, malformed, or references a barangay
// that no longer exists. Valid references are left untouched.
const assignMissingBarangays = async (Model, defaultBarangayId) => {
  const validIds = new Set(
    (await Barangay.find({}).select('_id').lean()).map((barangay) => String(barangay._id)),
  );

  const documents = await Model.find({}).select('_id barangay').lean();
  const invalid = documents.filter((document) => (
    !document.barangay || !validIds.has(String(document.barangay))
  ));

  if (invalid.length > 0) {
    await Model.bulkWrite(invalid.map((document) => ({
      updateOne: {
        filter: { _id: document._id },
        update: { $set: { barangay: defaultBarangayId } },
      },
    })));
  }

  return invalid.length;
};

const run = async () => {
  if (!process.env.MONGO_URI || !process.env.MONGO_URI.trim()) {
    throw new Error('MONGO_URI is not configured. Set it in .env before running this migration.');
  }

  await mongoose.connect(process.env.MONGO_URI);

  const syncedBarangays = await syncSurigaoBarangays();

  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const barangaysWithTrial = await Barangay.updateMany(
    {
      $or: [
        { plan: { $exists: false } },
        { plan: null },
        { trialEndsAt: { $exists: false } },
        { trialEndsAt: null },
      ],
    },
    {
      $set: {
        plan: 'trial',
        subscriptionStatus: 'trialing',
        trialEndsAt,
        currentPeriodEnd: null,
      },
    },
  );

  const washington = await Barangay.findOne({ name: DEFAULT_BARANGAY }).select('_id');
  if (!washington) {
    throw new Error(`Barangay ${DEFAULT_BARANGAY} could not be created.`);
  }

  const studentsToResidents = await User.updateMany(
    { role: 'student' },
    { $set: { role: 'resident' } },
  );

  const releasedApplications = await Application.updateMany(
    { status: 'cash_released' },
    { $set: { status: 'released' } },
  );

  const usersAssigned = await assignMissingBarangays(User, washington._id);
  const programsAssigned = await assignMissingBarangays(AidProgram, washington._id);

  const barangays = await Barangay.find({}).select('_id name').lean();
  const barangayNamesById = new Map(barangays.map((barangay) => [String(barangay._id), barangay.name]));
  const programs = await AidProgram.find({}).select('_id barangay barangayName').lean();
  const programNameUpdates = programs
    .map((program) => ({
      program,
      name: barangayNamesById.get(String(program.barangay)),
    }))
    .filter(({ program, name }) => name && program.barangayName !== name)
    .map(({ program, name }) => ({
      updateOne: {
        filter: { _id: program._id },
        update: { $set: { barangayName: name } },
      },
    }));

  if (programNameUpdates.length > 0) {
    await AidProgram.bulkWrite(programNameUpdates);
  }

  console.log([
    `Barangays synced: ${syncedBarangays}`,
    `Barangays initialized with 14-day trial: ${barangaysWithTrial.modifiedCount}`,
    `Students converted to residents: ${studentsToResidents.modifiedCount}`,
    `Applications marked released: ${releasedApplications.modifiedCount}`,
    `Users assigned to ${DEFAULT_BARANGAY}: ${usersAssigned}`,
    `Programs assigned to ${DEFAULT_BARANGAY}: ${programsAssigned}`,
    `Programs backfilled with barangayName: ${programNameUpdates.length}`,
  ].join('\n'));
};

run()
  .catch((error) => {
    console.error(`Tenant migration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
