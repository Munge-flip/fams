// Regression tests for the public barangay directory and hardened barangay onboarding.
// Uses stubbed Mongoose models so it needs no database; run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRE = '1h';

const validation = require('./utils/validation');
validation.validateEmailDomain = async () => null;

const User = require('./models/User');
const Barangay = require('./models/Barangay');
const SubscriptionInvoice = require('./models/SubscriptionInvoice');
const { listBarangays, registerBarangay } = require('./controllers/barangayController');
const { SURIGAO_CITY_BARANGAYS } = require('./utils/syncBarangays');

const responseRecorder = () => {
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  return {
    statusCode: 200,
    body: undefined,
    cookies: [],
    done,
    error: undefined,
    fail(error) {
      this.error = error;
      resolveDone();
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      resolveDone();
      return this;
    },
    cookie(name, value, options) {
      this.cookies.push({ name, value, options });
      return this;
    },
  };
};

const request = (body) => ({ body, cookies: {}, get: () => undefined });

const invoke = async (handler, req, res) => {
  handler(req, res, (error) => res.fail(error));
  await Promise.race([res.done, new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (res.error) throw res.error;
  assert.notEqual(res.body, undefined, 'handler did not respond');
};

const chainable = (value) => {
  const promise = Promise.resolve(value);
  for (const method of ['select', 'populate', 'distinct', 'sort']) {
    promise[method] = () => promise;
  }
  return promise;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => Date.now() + days * DAY_MS;

const registrationBase = {
  city: 'Surigao City',
  province: 'Surigao del Norte',
  password: 'AdminPass1!',
  office: 'Barangay Hall',
  contactNo: '09171234567',
};

const makeBarangay = (name) => ({
  _id: new mongoose.Types.ObjectId(),
  name,
  city: 'Surigao City',
  province: 'Surigao del Norte',
  status: 'active',
  saved: false,
  async save() { this.saved = true; return this; },
  toObject() { return { ...this }; },
});

const stubUserCreate = () => {
  let createdUser = null;
  User.create = async (data) => {
    createdUser = {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      async populate() { return this; },
      toObject() {
        const { password, ...safe } = this;
        return safe;
      },
    };
    return createdUser;
  };
  return () => createdUser;
};

test('GET /api/barangays returns all 54 barangays with hasAdmin flags', async () => {
  const sorted = [...SURIGAO_CITY_BARANGAYS].sort();
  const docs = sorted.map((name) => ({
    _id: new mongoose.Types.ObjectId(),
    name,
    city: 'Surigao City',
    province: 'Surigao del Norte',
  }));
  const washington = docs.find((barangay) => barangay.name === 'Washington');

  let synced = [];
  Barangay.countDocuments = async () => 0;
  Barangay.bulkWrite = async (operations) => {
    synced = operations.map((operation) => operation.updateOne.filter.name);
    return { upsertedCount: 0 };
  };
  Barangay.find = () => chainable(docs);
  User.find = () => chainable([washington._id]);

  const originalFetch = global.fetch;
  const originalWarn = console.warn;
  global.fetch = async () => { throw new Error('offline'); };
  console.warn = () => {};

  const res = responseRecorder();
  try {
    await invoke(listBarangays, { user: null }, res);
  } finally {
    global.fetch = originalFetch;
    console.warn = originalWarn;
  }

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(synced.length, 54);
  assert.equal(res.body.data.length, 54);
  assert.deepEqual(res.body.data.map((barangay) => barangay.name), sorted);

  const byName = new Map(res.body.data.map((barangay) => [barangay.name, barangay]));
  assert.equal(byName.get('Washington').hasAdmin, true);
  assert.equal(byName.get('Luna').hasAdmin, false);
  assert.equal(byName.get('Taft').hasAdmin, false);
  assert.deepEqual(
    Object.keys(byName.get('Luna')).sort(),
    ['_id', 'city', 'hasAdmin', 'name', 'province'],
  );
});

test('registering Barangay Luna on the 7-day trial attaches to the selected barangay', async () => {
  const luna = makeBarangay('Luna');
  Barangay.findOne = async (query) => (String(query._id) === String(luna._id) ? luna : null);
  User.findOne = () => chainable(null);
  const getCreatedUser = stubUserCreate();
  let invoiceCreated = false;
  SubscriptionInvoice.create = async () => {
    invoiceCreated = true;
    return {};
  };

  const res = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayId: String(luna._id),
    adminName: 'Luna Administrator',
    email: 'admin.luna@example.com',
    selectedPlan: 'trial',
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(luna.saved, true);
  assert.equal(luna.plan, 'trial');
  assert.equal(luna.subscriptionStatus, 'trialing');
  assert.equal(luna.currentPeriodEnd, null);
  assert.equal(luna.maxResidents, 15);
  assert.equal(luna.maxPrograms, 2);
  assert.equal(luna.monthlyPrice, 0);
  assert.ok(luna.trialEndsAt.getTime() > daysFromNow(6) && luna.trialEndsAt.getTime() < daysFromNow(8));
  assert.equal(getCreatedUser().role, 'admin');
  assert.equal(String(getCreatedUser().barangay), String(luna._id));
  assert.equal(getCreatedUser().verificationStatus, 'verified');
  assert.equal(invoiceCreated, false);
  assert.equal(res.cookies[0].name, 'fams_token');
});

test('registering Barangay Taft on Barangay Standard records a ₱299 invoice', async () => {
  const taft = makeBarangay('Taft');
  Barangay.findOne = async (query) => (String(query._id) === String(taft._id) ? taft : null);
  User.findOne = () => chainable(null);
  const getCreatedUser = stubUserCreate();
  let createdInvoice = null;
  SubscriptionInvoice.create = async (data) => {
    createdInvoice = { ...data, _id: new mongoose.Types.ObjectId() };
    return createdInvoice;
  };

  const res = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayId: String(taft._id),
    adminName: 'Taft Administrator',
    email: 'admin.taft@example.com',
    selectedPlan: 'standard',
    paymentMethod: 'Maya',
    referenceNo: 'MAYA-TAFT-0001',
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(taft.plan, 'standard');
  assert.equal(taft.subscriptionStatus, 'active');
  assert.equal(taft.maxResidents, 50);
  assert.equal(taft.maxPrograms, 3);
  assert.equal(taft.monthlyPrice, 299);
  assert.ok(taft.currentPeriodEnd.getTime() > daysFromNow(29) && taft.currentPeriodEnd.getTime() < daysFromNow(31));
  assert.equal(getCreatedUser().role, 'admin');
  assert.equal(String(getCreatedUser().barangay), String(taft._id));
  assert.ok(createdInvoice);
  assert.equal(createdInvoice.amount, 299);
  assert.equal(createdInvoice.maxResidents, 50);
  assert.equal(createdInvoice.maxPrograms, 3);
  assert.equal(createdInvoice.plan, 'standard');
  assert.equal(createdInvoice.paymentMethod, 'Maya');
  assert.equal(createdInvoice.referenceNo, 'MAYA-TAFT-0001');
  assert.match(createdInvoice.invoiceNumber, /^INV-\d{4}-\d{4}$/);
  assert.equal(res.cookies[0].name, 'fams_token');
});

test('fallback barangayName strips Barangay/Brgy. prefixes and blocks existing admins', async () => {
  const washington = makeBarangay('Washington');
  let seenQuery = null;
  Barangay.findOne = async (query) => {
    seenQuery = query;
    return washington;
  };
  User.findOne = (query) => chainable(query.role === 'admin' ? { _id: new mongoose.Types.ObjectId() } : null);

  const conflict = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayName: 'Brgy. Washington',
    adminName: 'Second Washington Admin',
    email: 'second.washington@example.com',
    selectedPlan: 'trial',
  }), conflict);

  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.body.message, 'This barangay already has a registered administrator.');
  assert.ok(seenQuery.name instanceof RegExp);
  assert.equal(seenQuery.name.test('Washington'), true);
  assert.equal(seenQuery.name.test('Brgy. Washington'), false);

  const taft = makeBarangay('Taft');
  let created = false;
  Barangay.findOne = async (query) => (query.name?.test('Taft') ? taft : null);
  User.findOne = () => chainable(null);
  Barangay.create = async () => { created = true; return null; };
  stubUserCreate();

  const fallback = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayName: 'Barangay Taft',
    adminName: 'Taft Admin',
    email: 'admin.taft.fallback@example.com',
    selectedPlan: 'trial',
  }), fallback);

  assert.equal(fallback.statusCode, 201);
  assert.equal(created, false);
  assert.equal(String(fallback.body.data.barangay._id), String(taft._id));
});

test('registration returns clear 400 messages for missing fields and payment reference', async () => {
  const missingBarangay = responseRecorder();
  await invoke(registerBarangay, request({
    adminName: 'Admin',
    email: 'admin@example.com',
    password: 'AdminPass1!',
  }), missingBarangay);
  assert.equal(missingBarangay.statusCode, 400);
  assert.equal(missingBarangay.body.message, 'Barangay is required.');

  const taft = makeBarangay('Taft');
  Barangay.findOne = async () => taft;
  User.findOne = () => chainable(null);
  stubUserCreate();

  const weakPassword = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayId: String(taft._id),
    barangayName: 'Taft',
    adminName: 'Taft Admin',
    email: 'admin.taft.weak@example.com',
    password: 'weak',
    selectedPlan: 'trial',
  }), weakPassword);
  assert.equal(weakPassword.statusCode, 400);
  assert.match(weakPassword.body.message, /Password/);

  const missingReference = responseRecorder();
  await invoke(registerBarangay, request({
    ...registrationBase,
    barangayId: String(taft._id),
    adminName: 'Taft Admin',
    email: 'admin.taft.no.ref@example.com',
    selectedPlan: 'standard',
    paymentMethod: 'GCash',
  }), missingReference);
  assert.equal(missingReference.statusCode, 400);
  assert.equal(missingReference.body.message, 'Payment reference number is required.');
});
