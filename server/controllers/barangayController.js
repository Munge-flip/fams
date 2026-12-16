const bcrypt = require('bcryptjs');
const Barangay = require('../models/Barangay');
const User = require('../models/User');
const SubscriptionInvoice = require('../models/SubscriptionInvoice');
const { cookieOptions } = require('../config/cookie');
const asyncHandler = require('../utils/asyncHandler');
const { createToken } = require('../utils/token');
const {
  PAYMENT_METHODS,
  STANDARD_BASE_PROGRAMS,
  STANDARD_BASE_RESIDENTS,
  TRIAL_MAX_PROGRAMS,
  TRIAL_MAX_RESIDENTS,
  billingPeriodEndFrom,
  calculateStandardPrice,
  generateInvoiceNumber,
  trialEndFrom,
} = require('../utils/subscription');
const { isValidObjectId, validateEmailDomain, validateEmailFormat } = require('../utils/validation');
const { validatePassword } = require('./authController');
const { SURIGAO_CITY_BARANGAYS, syncSurigaoBarangays } = require('../utils/syncBarangays');

const ACTIVE_BARANGAY_TARGET = SURIGAO_CITY_BARANGAYS.length;
const registrationFields = [
  'barangayId', 'barangayName', 'city', 'province',
  'adminName', 'email', 'password',
  'office', 'contactNo',
  'selectedPlan', 'paymentMethod', 'referenceNo', 'maxResidents', 'maxPrograms',
];
const selectedPlans = ['trial', 'standard'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalizeBarangayName = (value) => String(value ?? '')
  .trim()
  .replace(/^(?:barangay|brgy\.?)\s+/i, '')
  .trim();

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

  const barangayId = typeof body.barangayId === 'string' ? body.barangayId.trim() : '';
  const barangayName = normalizeBarangayName(body.barangayName);

  if (barangayId) {
    if (!isValidObjectId(barangayId)) {
      return 'Select a valid barangay.';
    }
  } else if (!barangayName) {
    return 'Barangay is required.';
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

    const maxResidents = body.maxResidents === undefined ? STANDARD_BASE_RESIDENTS : body.maxResidents;
    const maxPrograms = body.maxPrograms === undefined ? STANDARD_BASE_PROGRAMS : body.maxPrograms;
    try {
      calculateStandardPrice({ maxResidents, maxPrograms });
    } catch (error) {
      return error.message;
    }
  }

  return null;
};

const adminBarangayIdsFor = async (barangayIds) => {
  if (!barangayIds.length) return new Set();

  const query = User.find({ role: 'admin', barangay: { $in: barangayIds } });
  const adminIds = typeof query.distinct === 'function'
    ? await query.distinct('barangay')
    : (await query).map((user) => user.barangay?._id || user.barangay);

  return new Set((adminIds || []).filter(Boolean).map((id) => String(id)));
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

  const adminBarangayIds = await adminBarangayIdsFor(
    barangays.map((barangay) => barangay._id ?? barangay.id),
  );

  const data = barangays.map((barangay) => {
    const source = typeof barangay.toObject === 'function' ? barangay.toObject() : barangay;
    const id = source._id ?? source.id;
    return {
      _id: id,
      name: source.name,
      city: source.city,
      province: source.province,
      hasAdmin: adminBarangayIds.has(String(id)),
    };
  });

  return res.status(200).json({ success: true, data });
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

  const barangayId = typeof req.body.barangayId === 'string' ? req.body.barangayId.trim() : '';
  const barangayName = normalizeBarangayName(req.body.barangayName);
  const city = typeof req.body.city === 'string' && req.body.city.trim() ? req.body.city.trim() : 'Surigao City';
  const province = typeof req.body.province === 'string' && req.body.province.trim() ? req.body.province.trim() : 'Surigao del Norte';
  const selectedPlan = req.body.selectedPlan || 'trial';
  const now = new Date();
  const trialEndsAt = trialEndFrom(now);
  const periodEnd = billingPeriodEndFrom(now);

  let existingBarangay;
  if (barangayId) {
    existingBarangay = await Barangay.findOne({ _id: barangayId, status: 'active' });
    if (!existingBarangay) {
      return res.status(400).json({ success: false, message: 'Select a valid barangay.' });
    }
  } else {
    existingBarangay = await Barangay.findOne({
      name: new RegExp(`^${escapeRegex(barangayName)}$`, 'i'),
      city: new RegExp(`^${escapeRegex(city)}$`, 'i'),
      province: new RegExp(`^${escapeRegex(province)}$`, 'i'),
      status: 'active',
    });
  }

  if (existingBarangay) {
    const existingAdmin = await User.findOne({ role: 'admin', barangay: existingBarangay._id });
    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: 'This barangay already has a registered administrator.',
      });
    }
  }

  const standardLimits = selectedPlan === 'standard'
    ? {
      maxResidents: req.body.maxResidents === undefined ? STANDARD_BASE_RESIDENTS : req.body.maxResidents,
      maxPrograms: req.body.maxPrograms === undefined ? STANDARD_BASE_PROGRAMS : req.body.maxPrograms,
    }
    : null;
  const monthlyPrice = standardLimits ? calculateStandardPrice(standardLimits) : 0;

  let barangay = existingBarangay;
  const subscriptionFields = selectedPlan === 'standard'
    ? {
      plan: 'standard',
      subscriptionStatus: 'active',
      trialEndsAt: barangay?.trialEndsAt || trialEndsAt,
      currentPeriodEnd: periodEnd,
      maxResidents: standardLimits.maxResidents,
      maxPrograms: standardLimits.maxPrograms,
      monthlyPrice,
    }
    : {
      plan: 'trial',
      subscriptionStatus: 'trialing',
      trialEndsAt,
      currentPeriodEnd: null,
      maxResidents: TRIAL_MAX_RESIDENTS,
      maxPrograms: TRIAL_MAX_PROGRAMS,
      monthlyPrice: 0,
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
      amount: monthlyPrice,
      maxResidents: standardLimits.maxResidents,
      maxPrograms: standardLimits.maxPrograms,
      paymentMethod: req.body.paymentMethod,
      referenceNo: req.body.referenceNo.trim(),
      status: 'paid',
      periodStart: now,
      periodEnd,
      paidAt: now,
    });
  }

  if (typeof user.populate === 'function') {
    await user.populate('barangay', 'name city province plan subscriptionStatus trialEndsAt currentPeriodEnd maxResidents maxPrograms monthlyPrice');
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
