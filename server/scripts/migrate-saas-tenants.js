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
const SubscriptionInvoice = require('../models/SubscriptionInvoice');
const { syncSurigaoBarangays } = require('../utils/syncBarangays');
const {
  STANDARD_BASE_PRICE,
  STANDARD_BASE_PROGRAMS,
  STANDARD_BASE_RESIDENTS,
  TRIAL_MAX_PROGRAMS,
  TRIAL_MAX_RESIDENTS,
  billingPeriodEndFrom,
  generateInvoiceNumber,
  trialEndFrom,
} = require('../utils/subscription');

const DEFAULT_BARANGAY = 'Washington';
const TRIAL_BARANGAY = 'Mabuhay';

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

  const now = new Date();
  const trialEndsAt = trialEndFrom(now);
  const trialFields = {
    plan: 'trial',
    subscriptionStatus: 'trialing',
    trialEndsAt,
    currentPeriodEnd: null,
    maxResidents: TRIAL_MAX_RESIDENTS,
    maxPrograms: TRIAL_MAX_PROGRAMS,
    monthlyPrice: 0,
  };

  const barangaysWithTrial = await Barangay.updateMany(
    {
      $or: [
        { plan: { $exists: false } },
        { plan: null },
        { trialEndsAt: { $exists: false } },
        { trialEndsAt: null },
      ],
    },
    { $set: trialFields },
  );

  await Barangay.updateMany(
    {
      plan: 'trial',
      $or: [
        { maxResidents: { $exists: false } },
        { maxResidents: null },
        { maxPrograms: { $exists: false } },
        { maxPrograms: null },
        { monthlyPrice: { $exists: false } },
        { monthlyPrice: null },
      ],
    },
    {
      $set: {
        maxResidents: TRIAL_MAX_RESIDENTS,
        maxPrograms: TRIAL_MAX_PROGRAMS,
        monthlyPrice: 0,
      },
    },
  );

  await Barangay.updateMany(
    {
      plan: 'standard',
      $or: [
        { maxResidents: { $exists: false } },
        { maxResidents: null },
        { maxPrograms: { $exists: false } },
        { maxPrograms: null },
        { monthlyPrice: { $exists: false } },
        { monthlyPrice: null },
      ],
    },
    {
      $set: {
        maxResidents: STANDARD_BASE_RESIDENTS,
        maxPrograms: STANDARD_BASE_PROGRAMS,
        monthlyPrice: STANDARD_BASE_PRICE,
      },
    },
  );

  const washington = await Barangay.findOne({ name: DEFAULT_BARANGAY });
  if (!washington) {
    throw new Error(`Barangay ${DEFAULT_BARANGAY} could not be created.`);
  }

  const washingtonPeriodEnd = washington.currentPeriodEnd && new Date(washington.currentPeriodEnd).getTime() > now.getTime()
    ? new Date(washington.currentPeriodEnd)
    : billingPeriodEndFrom(now);

  await Barangay.updateOne(
    { _id: washington._id },
    {
      $set: {
        plan: 'standard',
        subscriptionStatus: 'active',
        currentPeriodEnd: washingtonPeriodEnd,
        maxResidents: STANDARD_BASE_RESIDENTS,
        maxPrograms: STANDARD_BASE_PROGRAMS,
        monthlyPrice: STANDARD_BASE_PRICE,
      },
    },
  );

  const updatedInvoices = await SubscriptionInvoice.updateMany(
    {
      barangay: washington._id,
      $or: [
        { amount: { $ne: STANDARD_BASE_PRICE } },
        { maxResidents: { $exists: false } },
        { maxResidents: null },
        { maxPrograms: { $exists: false } },
        { maxPrograms: null },
      ],
    },
    {
      $set: {
        amount: STANDARD_BASE_PRICE,
        maxResidents: STANDARD_BASE_RESIDENTS,
        maxPrograms: STANDARD_BASE_PROGRAMS,
      },
    },
  );

  let createdInvoice = null;
  const invoiceCount = await SubscriptionInvoice.countDocuments({ barangay: washington._id });
  if (invoiceCount === 0) {
    createdInvoice = await SubscriptionInvoice.create({
      invoiceNumber: generateInvoiceNumber(now),
      barangay: washington._id,
      plan: 'standard',
      amount: STANDARD_BASE_PRICE,
      maxResidents: STANDARD_BASE_RESIDENTS,
      maxPrograms: STANDARD_BASE_PROGRAMS,
      paymentMethod: 'GCash',
      referenceNo: `MIGRATION-${now.getFullYear()}`,
      status: 'paid',
      periodStart: now,
      periodEnd: washingtonPeriodEnd,
      paidAt: now,
    });
  }

  const mabuhay = await Barangay.findOne({ name: TRIAL_BARANGAY }).select('_id');
  const mabuhayUpdated = mabuhay
    ? await Barangay.updateOne({ _id: mabuhay._id }, { $set: trialFields })
    : { modifiedCount: 0 };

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
    `Barangays initialized with 7-day trial: ${barangaysWithTrial.modifiedCount}`,
    `Barangay ${DEFAULT_BARANGAY} set to Standard (${STANDARD_BASE_RESIDENTS} residents, ${STANDARD_BASE_PROGRAMS} programs, ₱${STANDARD_BASE_PRICE}/month)`,
    `Barangay ${TRIAL_BARANGAY} trial refreshed: ${mabuhayUpdated.modifiedCount}`,
    `Standard invoices normalized: ${updatedInvoices.modifiedCount}${createdInvoice ? ', 1 created' : ''}`,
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
