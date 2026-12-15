const AidProgram = require('../models/AidProgram');
const Application = require('../models/Application');
const Document = require('../models/Document');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const {
  activeApplicationStatuses,
  applicationStatuses,
  applicationTransitions,
  isProgramFull,
  occupiesSlot,
  slotOccupyingStatuses,
} = require('../utils/applicationStatus');
const { TRIAL_EXPIRED_MESSAGE, hasActiveSubscription } = require('../utils/subscription');
const { barangayIdOf } = require('../utils/tenant');
const { isPlainObject, isValidDate, isValidObjectId } = require('../utils/validation');

const applicationFields = ['program', 'personalInfo', 'documents'];
const personalInfoFields = ['fullName', 'address', 'contactNo', 'birthdate'];

const applicationPopulation = [
  { path: 'applicant', select: 'name email role barangay contactNo', populate: { path: 'barangay', select: 'name city province' } },
  { path: 'program' },
  { path: 'documents' },
];

const validatePersonalInfo = (personalInfo) => {
  if (!isPlainObject(personalInfo)) {
    return 'personalInfo must be a valid object.';
  }

  const unexpectedField = Object.keys(personalInfo).find((field) => !personalInfoFields.includes(field));
  if (unexpectedField) {
    return `Unexpected personalInfo field: ${unexpectedField}.`;
  }

  for (const field of ['fullName', 'address', 'contactNo']) {
    if (personalInfo[field] !== undefined && typeof personalInfo[field] !== 'string') {
      return `personalInfo.${field} must be a string when provided.`;
    }
  }

  if (personalInfo.birthdate !== undefined && !isValidDate(personalInfo.birthdate)) {
    return 'personalInfo.birthdate must be a valid date when provided.';
  }

  return null;
};

const normalizePersonalInfo = (personalInfo) => {
  const normalized = { ...personalInfo };

  for (const field of ['fullName', 'address', 'contactNo']) {
    if (normalized[field] !== undefined) {
      normalized[field] = normalized[field].trim();
    }
  }

  if (normalized.birthdate !== undefined) {
    normalized.birthdate = new Date(normalized.birthdate);
  }

  return normalized;
};

// Applications inherit their tenant from their program, so an administrator's scope is the
// set of program ids owned by their barangay. Residents stay scoped to their own records.
const tenantProgramIds = async (user) => AidProgram.find({ barangay: barangayIdOf(user) }).distinct('_id');

const getApplicationForUser = async (id, user) => {
  const scope = user.role === 'admin'
    ? { program: { $in: await tenantProgramIds(user) } }
    : { applicant: user._id };
  return Application.findOne({ _id: id, ...scope }).populate(applicationPopulation);
};

const listApplications = asyncHandler(async (req, res) => {
  const query = req.user.role === 'admin'
    ? { program: { $in: await tenantProgramIds(req.user) } }
    : { applicant: req.user._id };
  const applications = await Application.find(query).sort({ submittedAt: -1 }).populate(applicationPopulation);
  return res.status(200).json({ success: true, data: applications });
});

const getApplication = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid application identifier.' });
  }

  const application = await getApplicationForUser(req.params.id, req.user);
  if (!application) {
    return res.status(404).json({ success: false, message: 'Application not found.' });
  }

  return res.status(200).json({ success: true, data: application });
});

const createApplication = asyncHandler(async (req, res) => {
  if (req.user.verificationStatus !== 'verified') {
    return res.status(403).json({ success: false, message: 'Your profile must be verified before you can apply.' });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ success: false, message: 'A JSON object is required.' });
  }

  const unexpectedField = Object.keys(req.body).find((field) => !applicationFields.includes(field));
  if (unexpectedField) {
    return res.status(400).json({ success: false, message: `Unexpected field: ${unexpectedField}.` });
  }

  if (!isValidObjectId(req.body.program)) {
    return res.status(400).json({ success: false, message: 'program must be a valid MongoDB ObjectId.' });
  }

  const personalInfoError = validatePersonalInfo(req.body.personalInfo);
  if (personalInfoError) {
    return res.status(400).json({ success: false, message: personalInfoError });
  }

  if (!Array.isArray(req.body.documents) || req.body.documents.length === 0) {
    return res.status(400).json({ success: false, message: 'At least one supporting document is required.' });
  }

  const invalidDocument = req.body.documents.find((documentId) => !isValidObjectId(documentId));
  if (invalidDocument) {
    return res.status(400).json({ success: false, message: 'Each document must be a valid uploaded document.' });
  }

  const pendingDocuments = await Document.find({
    _id: { $in: req.body.documents },
    uploader: req.user._id,
    application: null,
  });

  if (pendingDocuments.length !== req.body.documents.length) {
    return res.status(400).json({ success: false, message: 'Each document must be a valid uploaded document owned by your account.' });
  }

  const program = await AidProgram.findOne({ _id: req.body.program, barangay: barangayIdOf(req.user) });
  if (!program) {
    return res.status(404).json({ success: false, message: 'Aid program not found.' });
  }

  if (program.status !== 'active') {
    return res.status(400).json({ success: false, message: 'Applications are not accepted for this program.' });
  }

  if (program.deadline.getTime() < Date.now()) {
    return res.status(400).json({ success: false, message: 'The program deadline has passed.' });
  }

  const activeApplication = await Application.findOne({
    applicant: req.user._id,
    program: program._id,
    status: { $in: activeApplicationStatuses },
  });

  if (activeApplication) {
    return res.status(409).json({ success: false, message: 'You already have an active application for this program.' });
  }

  // Only statuses that occupy a slot count towards the limit, so released beneficiaries
  // keep their slot and denied or in-review applications do not consume one.
  const occupiedCount = await Application.countDocuments({
    program: program._id,
    status: { $in: slotOccupyingStatuses },
  });

  if (isProgramFull(program.slots, occupiedCount)) {
    return res.status(409).json({ success: false, message: 'This program has reached its application capacity.' });
  }

  const application = await Application.create({
    applicant: req.user._id,
    program: program._id,
    personalInfo: normalizePersonalInfo(req.body.personalInfo),
  });

  await Promise.all(pendingDocuments.map(async (document) => {
    document.application = application._id;
    await document.save();
    application.documents.push(document._id);
  }));
  await application.save();
  await application.populate(applicationPopulation);

  return res.status(201).json({ success: true, data: application });
});

const updateApplicationStatus = asyncHandler(async (req, res) => {
  const barangay = req.user?.barangay;
  if (barangay && typeof barangay === 'object' && barangay.subscriptionStatus !== undefined && !hasActiveSubscription(barangay)) {
    return res.status(403).json({ success: false, message: TRIAL_EXPIRED_MESSAGE });
  }

  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid application identifier.' });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ success: false, message: 'A JSON object is required.' });
  }

  const allowedFields = ['status', 'remarks'];
  const unexpectedField = Object.keys(req.body).find((field) => !allowedFields.includes(field));
  if (unexpectedField) {
    return res.status(400).json({ success: false, message: `Unexpected field: ${unexpectedField}.` });
  }

  if (!applicationStatuses.includes(req.body.status)) {
    return res.status(400).json({ success: false, message: 'status must be a valid application status.' });
  }

  if (req.body.remarks !== undefined && typeof req.body.remarks !== 'string') {
    return res.status(400).json({ success: false, message: 'remarks must be a string when provided.' });
  }

  const application = await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, message: 'Application not found.' });
  }

  // The administrator must own the program the application belongs to; a cross-tenant
  // identifier reads exactly like a missing application.
  const program = await AidProgram.findOne({ _id: application.program, barangay: barangayIdOf(req.user) });
  if (!program) {
    return res.status(404).json({ success: false, message: 'Application not found.' });
  }

  if (application.status !== req.body.status && !applicationTransitions[application.status].includes(req.body.status)) {
    return res.status(400).json({ success: false, message: 'Invalid application status transition.' });
  }

  // Accepting a beneficiary consumes a slot, so a free slot must remain. Releasing and
  // undoing a release keep the same slot, so those transitions are exempt from this check.
  if (!occupiesSlot(application.status) && occupiesSlot(req.body.status)) {
    const occupiedCount = await Application.countDocuments({ program: program._id, status: { $in: slotOccupyingStatuses } });

    if (isProgramFull(program.slots, occupiedCount)) {
      return res.status(409).json({ success: false, message: 'This program has reached its full number of slots.' });
    }
  }

  application.status = req.body.status;
  if (req.body.remarks !== undefined) {
    application.remarks = req.body.remarks;
  }
  application.updatedAt = new Date();
  await application.save();
  await application.populate(applicationPopulation);

  return res.status(200).json({ success: true, data: application });
});

const cancelApplication = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid application identifier.' });
  }

  const application = await Application.findOne({ _id: req.params.id, applicant: req.user._id });
  if (!application) {
    return res.status(404).json({ success: false, message: 'Application not found.' });
  }

  if (application.status !== 'submitted') {
    return res.status(400).json({ success: false, message: 'Only submitted applications can be cancelled.' });
  }

  await application.deleteOne();
  return res.status(200).json({ success: true, data: { message: 'Application cancelled successfully.' } });
});

module.exports = {
  cancelApplication,
  createApplication,
  getApplication,
  listApplications,
  updateApplicationStatus,
};
