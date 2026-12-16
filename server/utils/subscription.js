const crypto = require('crypto');

const TRIAL_DAYS = 7;
const TRIAL_MAX_RESIDENTS = 15;
const TRIAL_MAX_PROGRAMS = 2;
const STANDARD_BASE_PRICE = 299;
const STANDARD_BASE_RESIDENTS = 50;
const STANDARD_BASE_PROGRAMS = 3;
const RESIDENT_STEP = 25;
const RESIDENT_STEP_PRICE = 50;
const PROGRAM_STEP = 1;
const PROGRAM_STEP_PRICE = 50;
const BILLING_PERIOD_DAYS = 30;
const TRIAL_EXPIRED_MESSAGE = 'Your 7-day free trial has expired. Please subscribe to Barangay Standard (₱299/month) to continue.';
const PAYMENT_METHODS = ['GCash', 'Maya', 'Bank Transfer'];

const calculateStandardPrice = ({ maxResidents, maxPrograms } = {}) => {
  if (
    !Number.isInteger(maxResidents)
    || maxResidents < STANDARD_BASE_RESIDENTS
    || (maxResidents - STANDARD_BASE_RESIDENTS) % RESIDENT_STEP !== 0
  ) {
    throw new Error(
      `maxResidents must be an integer of at least ${STANDARD_BASE_RESIDENTS} and a multiple of ${RESIDENT_STEP}.`,
    );
  }

  if (
    !Number.isInteger(maxPrograms)
    || maxPrograms < STANDARD_BASE_PROGRAMS
    || (maxPrograms - STANDARD_BASE_PROGRAMS) % PROGRAM_STEP !== 0
  ) {
    throw new Error(`maxPrograms must be an integer of at least ${STANDARD_BASE_PROGRAMS}.`);
  }

  return STANDARD_BASE_PRICE
    + ((maxResidents - STANDARD_BASE_RESIDENTS) / RESIDENT_STEP) * RESIDENT_STEP_PRICE
    + ((maxPrograms - STANDARD_BASE_PROGRAMS) / PROGRAM_STEP) * PROGRAM_STEP_PRICE;
};

const getEffectiveLimits = (barangay) => {
  if (!barangay || barangay.plan !== 'standard') {
    return {
      maxResidents: TRIAL_MAX_RESIDENTS,
      maxPrograms: TRIAL_MAX_PROGRAMS,
      monthlyPrice: 0,
    };
  }

  const maxResidents = Number.isInteger(barangay.maxResidents) && barangay.maxResidents >= STANDARD_BASE_RESIDENTS
    ? barangay.maxResidents
    : STANDARD_BASE_RESIDENTS;
  const maxPrograms = Number.isInteger(barangay.maxPrograms) && barangay.maxPrograms >= STANDARD_BASE_PROGRAMS
    ? barangay.maxPrograms
    : STANDARD_BASE_PROGRAMS;
  const monthlyPrice = Number.isFinite(barangay.monthlyPrice)
    ? barangay.monthlyPrice
    : calculateStandardPrice({ maxResidents, maxPrograms });

  return { maxResidents, maxPrograms, monthlyPrice };
};

const hasActiveSubscription = (barangay) => {
  if (!barangay) return false;

  const now = Date.now();

  if (barangay.subscriptionStatus === 'active') {
    return Boolean(
      barangay.currentPeriodEnd
      && new Date(barangay.currentPeriodEnd).getTime() > now,
    );
  }

  if (barangay.subscriptionStatus === 'trialing') {
    return !barangay.trialEndsAt || new Date(barangay.trialEndsAt).getTime() > now;
  }

  return false;
};

const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

const trialEndFrom = (now = new Date()) => addDays(now, TRIAL_DAYS);

const billingPeriodEndFrom = (now = new Date()) => addDays(now, BILLING_PERIOD_DAYS);

const generateInvoiceNumber = (now = new Date()) => {
  const serial = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  return `INV-${now.getFullYear()}-${serial}`;
};

module.exports = {
  BILLING_PERIOD_DAYS,
  PAYMENT_METHODS,
  PROGRAM_STEP,
  PROGRAM_STEP_PRICE,
  RESIDENT_STEP,
  RESIDENT_STEP_PRICE,
  STANDARD_BASE_PRICE,
  STANDARD_BASE_PROGRAMS,
  STANDARD_BASE_RESIDENTS,
  TRIAL_DAYS,
  TRIAL_EXPIRED_MESSAGE,
  TRIAL_MAX_PROGRAMS,
  TRIAL_MAX_RESIDENTS,
  addDays,
  billingPeriodEndFrom,
  calculateStandardPrice,
  generateInvoiceNumber,
  getEffectiveLimits,
  hasActiveSubscription,
  trialEndFrom,
};
