const crypto = require('crypto');

const SUBSCRIPTION_PRICE = 250;
const TRIAL_DAYS = 14;
const BILLING_PERIOD_DAYS = 30;
const TRIAL_EXPIRED_MESSAGE = 'Your 14-day free trial has expired. Please subscribe to Barangay Standard (₱250/month) to continue.';
const PAYMENT_METHODS = ['GCash', 'Maya', 'Bank Transfer'];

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
  SUBSCRIPTION_PRICE,
  TRIAL_DAYS,
  TRIAL_EXPIRED_MESSAGE,
  addDays,
  billingPeriodEndFrom,
  generateInvoiceNumber,
  hasActiveSubscription,
  trialEndFrom,
};
