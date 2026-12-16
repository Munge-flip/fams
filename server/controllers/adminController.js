const User = require('../models/User');
const AidProgram = require('../models/AidProgram');
const Application = require('../models/Application');
const Barangay = require('../models/Barangay');
const SubscriptionInvoice = require('../models/SubscriptionInvoice');
const asyncHandler = require('../utils/asyncHandler');
const { slotOccupyingStatuses } = require('../utils/applicationStatus');
const {
  PAYMENT_METHODS,
  STANDARD_BASE_PROGRAMS,
  STANDARD_BASE_RESIDENTS,
  billingPeriodEndFrom,
  calculateStandardPrice,
  generateInvoiceNumber,
  getEffectiveLimits,
  hasActiveSubscription,
} = require('../utils/subscription');
const { barangayIdOf } = require('../utils/tenant');
const { isValidObjectId } = require('../utils/validation');

const beneficiaryRoles = ['resident'];
const verificationStatuses = ['verified', 'needs_correction'];

const toSafeUser = (user) => {
  const { password, ...safeUser } = user.toObject();
  return safeUser;
};

const listUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ role: { $in: beneficiaryRoles }, barangay: barangayIdOf(req.user) })
    .sort({ createdAt: -1 })
    .select('-password')
    .populate('barangay', 'name city province');

  return res.status(200).json({ success: true, data: users });
});

const getUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid user identifier.' });
  }

  const user = await User.findOne({ _id: req.params.id, barangay: barangayIdOf(req.user) })
    .select('-password')
    .populate('barangay', 'name city province');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  return res.status(200).json({ success: true, data: toSafeUser(user) });
});

const verifyUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid user identifier.' });
  }

  const { status, remarks } = req.body || {};
  if (!verificationStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid verification status.' });
  }

  if (status === 'needs_correction' && (typeof remarks !== 'string' || !remarks.trim())) {
    return res.status(400).json({ success: false, message: 'Remarks are required when requesting profile correction.' });
  }

  const user = await User.findOne({ _id: req.params.id, barangay: barangayIdOf(req.user) })
    .populate('barangay', 'name city province');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  user.verificationStatus = status;
  user.verificationRemarks = typeof remarks === 'string' ? remarks.trim() : '';
  await user.save();

  return res.status(200).json({ success: true, data: toSafeUser(user) });
});

const listProgramBeneficiaries = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid program identifier.' });
  }

  const program = await AidProgram.findOne({ _id: req.params.id, barangay: barangayIdOf(req.user) });
  if (!program) {
    return res.status(404).json({ success: false, message: 'Aid program not found.' });
  }

  // Accepted beneficiaries hold a slot, so the list uses the same status set as the
  // slot count: released beneficiaries stay listed after their assistance is released.
  // Most recent approval first. `updatedAt` is the closest reliable field: it is stamped
  // by every status change because the model has no dedicated `approvedAt` (release and
  // undo refresh it too), and rows never status-changed fall back to submission order.
  const beneficiaries = await Application.find({ program: program._id, status: { $in: slotOccupyingStatuses } })
    .sort({ updatedAt: -1, submittedAt: -1 })
    .populate({
      path: 'applicant',
      select: 'name email barangay contactNo',
      populate: { path: 'barangay', select: 'name city province' },
    });

  return res.status(200).json({ success: true, data: { program, beneficiaries } });
});

const toBarangayObject = (barangay) => (
  typeof barangay.toObject === 'function' ? barangay.toObject() : { ...barangay }
);

const populatedAdminBarangay = (user) => {
  const barangay = user?.barangay;
  if (barangay && typeof barangay === 'object' && barangay.subscriptionStatus !== undefined) {
    return barangay;
  }
  return null;
};

const getSubscription = asyncHandler(async (req, res) => {
  const barangayId = barangayIdOf(req.user);
  if (!isValidObjectId(barangayId)) {
    return res.status(400).json({ success: false, message: 'Your administrator account is not linked to a barangay.' });
  }

  const barangay = populatedAdminBarangay(req.user) || await Barangay.findById(barangayId);
  if (!barangay) {
    return res.status(404).json({ success: false, message: 'Barangay not found.' });
  }

  const invoices = await SubscriptionInvoice.find({ barangay: barangay._id }).sort({ paidAt: -1, createdAt: -1 });
  const limits = getEffectiveLimits(barangay);
  const residentCount = await User.countDocuments({ role: 'resident', barangay: barangay._id });
  const activeProgramCount = await AidProgram.countDocuments({ barangay: barangay._id, status: 'active' });
  const isActive = hasActiveSubscription(barangay);
  const subscription = {
    ...toBarangayObject(barangay),
    ...limits,
    isActive,
    residentCount,
    activeProgramCount,
  };

  return res.status(200).json({
    success: true,
    data: {
      ...subscription,
      subscription,
      barangay: toBarangayObject(barangay),
      isActive,
      residentCount,
      activeProgramCount,
      invoices,
    },
  });
});

const checkoutSubscription = asyncHandler(async (req, res) => {
  const body = req.body || {};

  if (!PAYMENT_METHODS.includes(body.paymentMethod)) {
    return res.status(400).json({ success: false, message: 'Select a valid payment method (GCash, Maya, or Bank Transfer).' });
  }

  if (typeof body.referenceNo !== 'string' || !body.referenceNo.trim()) {
    return res.status(400).json({ success: false, message: 'Payment reference number is required.' });
  }

  const maxResidents = body.maxResidents === undefined ? STANDARD_BASE_RESIDENTS : body.maxResidents;
  const maxPrograms = body.maxPrograms === undefined ? STANDARD_BASE_PROGRAMS : body.maxPrograms;
  let amount;
  try {
    amount = calculateStandardPrice({ maxResidents, maxPrograms });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }

  const barangayId = barangayIdOf(req.user);
  if (!isValidObjectId(barangayId)) {
    return res.status(400).json({ success: false, message: 'Your administrator account is not linked to a barangay.' });
  }

  const barangay = populatedAdminBarangay(req.user) || await Barangay.findById(barangayId);
  if (!barangay) {
    return res.status(404).json({ success: false, message: 'Barangay not found.' });
  }

  const now = new Date();
  const existingEnd = barangay.currentPeriodEnd ? new Date(barangay.currentPeriodEnd) : null;
  const isCurrentlyActive = hasActiveSubscription(barangay);
  const periodStart = isCurrentlyActive && existingEnd && existingEnd.getTime() > now.getTime()
    ? existingEnd
    : now;
  const periodEnd = billingPeriodEndFrom(periodStart);

  barangay.plan = 'standard';
  barangay.subscriptionStatus = 'active';
  barangay.currentPeriodEnd = periodEnd;
  barangay.maxResidents = maxResidents;
  barangay.maxPrograms = maxPrograms;
  barangay.monthlyPrice = amount;
  if (typeof barangay.save === 'function') {
    await barangay.save();
  }

  const invoice = await SubscriptionInvoice.create({
    invoiceNumber: generateInvoiceNumber(now),
    barangay: barangay._id,
    plan: 'standard',
    amount,
    maxResidents,
    maxPrograms,
    paymentMethod: body.paymentMethod,
    referenceNo: body.referenceNo.trim(),
    status: 'paid',
    periodStart,
    periodEnd,
    paidAt: now,
  });

  const isActive = hasActiveSubscription(barangay);
  const limits = getEffectiveLimits(barangay);
  const subscription = { ...toBarangayObject(barangay), ...limits, isActive };

  return res.status(200).json({
    success: true,
    data: {
      ...subscription,
      subscription,
      barangay: toBarangayObject(barangay),
      isActive,
      invoice,
    },
  });
});

module.exports = {
  checkoutSubscription,
  getSubscription,
  getUser,
  listProgramBeneficiaries,
  listUsers,
  verifyUser,
};
