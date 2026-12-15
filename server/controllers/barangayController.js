const bcrypt = require('bcryptjs');
const Barangay = require('../models/Barangay');
const User = require('../models/User');
const SubscriptionInvoice = require('../models/SubscriptionInvoice');
const { cookieOptions } = require('../config/cookie');
const asyncHandler = require('../utils/asyncHandler');
const { createToken } = require('../utils/token');
const {
  PAYMENT_METHODS,
  SUBSCRIPTION_PRICE,
  billingPeriodEndFrom,
  generateInvoiceNumber,
  trialEndFrom,
} = require('../utils/subscription');
const { validateEmailDomain, validateEmailFormat } = require('../utils/validation');
const { validatePassword } = require('./authController');
const { SURIGAO_CITY_BARANGAYS, syncSurigaoBarangays } = require('../utils/syncBarangays');

const ACTIVE_BARANGAY_TARGET = SURIGAO_CITY_BARANGAYS.length;
const registrationFields = [
  'barangayName', 'city', 'province',
  'adminName', 'email', 'password',
  'office', 'contactNo',
  'selectedPlan', 'paymentMethod', 'referenceNo',
];
const selectedPlans = ['trial', 'standard'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toSafeUser = (user) => {
  if (typeof user.toObject === 'function') {
    const { password, ...safeUser } = user.toObject();
    return safeUser;
  }

  const { password, ...safeUser } = user;
  return safeUser;
};

const isNativeClient = (req) => (
  typeof req.get === 'function' && req.get('X-Client-Platform') === 'capacitor'
);

const validateRegisterPayload = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'A JSON object is required.';
  }

  const unexpectedField = Object.keys(body).find((field) => !registrationFields.includes(field));
  if (unexpectedField) {
    return `Unexpected field: ${unexpectedField}.`;
  }

  if (typeof body.barangayName !== 'string' || !body.barangayName.trim()) {
    return 'Barangay name is required.';
  }

  if (typeof body.adminName !== 'string' || !body.adminName.trim()) {
    return 'Administrator name is required.';
  }

  const emailError = validateEmailFormat(body.email);
  if (emailError) {
    return emailError;
  }

  const passwordError = validatePassword(body.password);
  if (passwordError) {
    return passwordError;
  }

  const selectedPlan = body.selectedPlan || 'trial';
  if (!selectedPlans.includes(selectedPlan)) {
    return 'selectedPlan must be trial or standard.';
  }

  if (selectedPlan === 'standard') {
    if (!PAYMENT_METHODS.includes(body.paymentMethod)) {
      return 'Select a valid payment method (GCash, Maya, or Bank Transfer).';
    }

    if (typeof body.referenceNo !== 'string' || !body.referenceNo.trim()) {
      return 'Payment reference number is required.';
    }
  }

  return null;
};

// Public on purpose: the registration form needs the dropdown before an account exists.
// A fresh deployment starts with an empty collection, so the first request seeds it.
const listBarangays = asyncHandler(async (req, res) => {
  const activeCount = await Barangay.countDocuments({ status: 'active' });
  if (activeCount < ACTIVE_BARANGAY_TARGET) {
    await syncSurigaoBarangays();
  }

  const barangays = await Barangay.find({ status: 'active' })
    .sort({ name: 1 })
    .select('name city province');

  return res.status(200).json({ success: true, data: barangays });
});

const registerBarangay = asyncHandler(async (req, res) => {
  const validationError = validateRegisterPayload(req.body);
  if (validationError) {
    return res.status(400).json({ success: false, message: validationError });
  }

  const domainError = await validateEmailDomain(req.body.email);
  if (domainError) {
    return res.status(400).json({ success: false, message: domainError });
  }

  const email = req.body.email.trim().toLowerCase();
  const existingEmail = await User.findOne({ email });
  if (existingEmail) {
    return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
  }

  const barangayName = req.body.barangayName.trim();
  const city = typeof req.body.city === 'string' && req.body.city.trim() ? req.body.city.trim() : 'Surigao City';
  const province = typeof req.body.province === 'string' && req.body.province.trim() ? req.body.province.trim() : 'Surigao del Norte';
  const selectedPlan = req.body.selectedPlan || 'trial';
  const now = new Date();
  const trialEndsAt = trialEndFrom(now);
  const periodEnd = billingPeriodEndFrom(now);

  const existingBarangay = await Barangay.findOne({
    name: new RegExp(`^${escapeRegex(barangayName)}$`, 'i'),
    status: 'active',
  });

  if (existingBarangay) {
    const existingAdmin = await User.findOne({ role: 'admin', barangay: existingBarangay._id });
    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: 'This barangay already has a registered administrator.',
      });
    }
  }

  let barangay = existingBarangay;
  const subscriptionFields = selectedPlan === 'standard'
    ? {
      plan: 'standard',
      subscriptionStatus: 'active',
      trialEndsAt: barangay?.trialEndsAt || trialEndsAt,
      currentPeriodEnd: periodEnd,
    }
    : {
      plan: 'trial',
      subscriptionStatus: 'trialing',
      trialEndsAt,
      currentPeriodEnd: null,
    };

  if (barangay) {
    barangay.city = city;
    barangay.province = province;
    Object.assign(barangay, subscriptionFields);
    if (typeof barangay.save === 'function') {
      await barangay.save();
    }
  } else {
    barangay = await Barangay.create({
      name: barangayName,
      city,
      province,
      status: 'active',
      ...subscriptionFields,
    });
  }

  const password = await bcrypt.hash(req.body.password, 12);
  const user = await User.create({
    name: req.body.adminName.trim(),
    email,
    password,
    role: 'admin',
    barangay: barangay._id,
    verificationStatus: 'verified',
    office: typeof req.body.office === 'string' ? req.body.office.trim() : '',
    contactNo: typeof req.body.contactNo === 'string' ? req.body.contactNo.trim() : '',
  });

  let invoice = null;
  if (selectedPlan === 'standard') {
    invoice = await SubscriptionInvoice.create({
      invoiceNumber: generateInvoiceNumber(now),
      barangay: barangay._id,
      plan: 'standard',
      amount: SUBSCRIPTION_PRICE,
      paymentMethod: req.body.paymentMethod,
      referenceNo: req.body.referenceNo.trim(),
      status: 'paid',
      periodStart: now,
      periodEnd,
      paidAt: now,
    });
  }

  if (typeof user.populate === 'function') {
    await user.populate('barangay', 'name city province plan subscriptionStatus trialEndsAt currentPeriodEnd');
  }

  const token = createToken(user);
  res.cookie('fams_token', token, cookieOptions());

  const body = {
    success: true,
    data: {
      user: toSafeUser(user),
      barangay,
      ...(invoice ? { invoice } : {}),
    },
  };

  if (isNativeClient(req)) {
    body.token = token;
  }

  return res.status(201).json(body);
});

module.exports = { listBarangays, registerBarangay };
