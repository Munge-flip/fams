// Regression tests for barangay onboarding and SaaS subscription billing.
// Uses stubbed Mongoose models so it needs no database; run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRE = '1h';

const validation = require('./utils/validation');
validation.validateEmailDomain = async () => null;

const User = require('./models/User');
const Barangay = require('./models/Barangay');
const AidProgram = require('./models/AidProgram');
const SubscriptionInvoice = require('./models/SubscriptionInvoice');
const { registerBarangay } = require('./controllers/barangayController');
const { checkoutSubscription } = require('./controllers/adminController');
const { createProgram } = require('./controllers/programController');
const { updateApplicationStatus } = require('./controllers/applicationController');
const { TRIAL_EXPIRED_MESSAGE, hasActiveSubscription } = require('./utils/subscription');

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

const daysFromNow = (days) => Date.now() + days * 24 * 60 * 60 * 1000;

const baseRegistration = {
  barangayName: 'Washington',
  city: 'Surigao City',
  province: 'Surigao del Norte',
  adminName: 'Maria Santos',
  email: 'admin@example.com',
  password: 'AdminPass1!',
  office: 'Barangay Hall',
  contactNo: '09171234567',
};

const stubOnboardingModels = () => {
  let createdBarangay = null;
  let createdUser = null;
  let createdInvoice = null;

  Barangay.findOne = async () => null;
  Barangay.create = async (data) => {
    createdBarangay = {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      async save() { return this; },
      toObject() { return { ...this }; },
    };
    return createdBarangay;
  };

  User.findOne = () => chainable(null);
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

  SubscriptionInvoice.create = async (data) => {
    createdInvoice = { ...data, _id: new mongoose.Types.ObjectId() };
    return createdInvoice;
  };

  return {
    getBarangay: () => createdBarangay,
    getUser: () => createdUser,
    getInvoice: () => createdInvoice,
  };
};

test('POST /api/barangays/register creates a 14-day trial tenant and signs the admin in', async () => {
  const created = stubOnboardingModels();

  const res = responseRecorder();
  await invoke(registerBarangay, request({ ...baseRegistration, selectedPlan: 'trial' }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.user.email, 'admin@example.com');
  assert.equal(res.body.data.user.role, 'admin');
  assert.equal(res.body.data.user.verificationStatus, 'verified');
  assert.equal(res.body.data.user.password, undefined);
  assert.equal(String(res.body.data.user.barangay), String(created.getBarangay()._id));
  assert.equal(created.getBarangay().plan, 'trial');
  assert.equal(created.getBarangay().subscriptionStatus, 'trialing');
  assert.equal(created.getBarangay().currentPeriodEnd, null);
  assert.ok(
    created.getBarangay().trialEndsAt.getTime() > daysFromNow(13)
    && created.getBarangay().trialEndsAt.getTime() < daysFromNow(15),
    'trial should end in 14 days',
  );
  assert.equal(await bcrypt.compare('AdminPass1!', created.getUser().password), true);
  assert.equal(created.getInvoice(), null);
  assert.equal(res.cookies[0].name, 'fams_token');
});

test('POST /api/barangays/register creates a paid Barangay Standard tenant with an invoice', async () => {
  const created = stubOnboardingModels();

  const res = responseRecorder();
  await invoke(registerBarangay, request({
    ...baseRegistration,
    email: 'standard-admin@example.com',
    selectedPlan: 'standard',
    paymentMethod: 'GCash',
    referenceNo: 'GCASH-2026-0001',
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(created.getBarangay().plan, 'standard');
  assert.equal(created.getBarangay().subscriptionStatus, 'active');
  assert.ok(
    created.getBarangay().currentPeriodEnd.getTime() > daysFromNow(29)
    && created.getBarangay().currentPeriodEnd.getTime() < daysFromNow(31),
    'paid period should run for 30 days',
  );
  assert.equal(res.cookies[0].name, 'fams_token');

  const invoice = created.getInvoice();
  assert.ok(invoice, 'a standard subscription must record an invoice');
  assert.match(invoice.invoiceNumber, /^INV-\d{4}-\d{4}$/);
  assert.equal(invoice.amount, 250);
  assert.equal(invoice.plan, 'standard');
  assert.equal(invoice.paymentMethod, 'GCash');
  assert.equal(invoice.referenceNo, 'GCASH-2026-0001');
  assert.equal(invoice.status, 'paid');
  assert.equal(String(invoice.barangay), String(created.getBarangay()._id));
  assert.equal(
    Math.round((invoice.periodEnd.getTime() - invoice.periodStart.getTime()) / (24 * 60 * 60 * 1000)),
    30,
  );
});

test('an expired trial blocks admin writes until checkout activates Barangay Standard', async () => {
  const expiredBarangay = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Washington',
    city: 'Surigao City',
    province: 'Surigao del Norte',
    plan: 'trial',
    subscriptionStatus: 'trialing',
    trialEndsAt: new Date(daysFromNow(-1)),
    currentPeriodEnd: null,
    async save() { this.saved = true; return this; },
    toObject() {
      return {
        _id: this._id,
        name: this.name,
        city: this.city,
        province: this.province,
        plan: this.plan,
        subscriptionStatus: this.subscriptionStatus,
        trialEndsAt: this.trialEndsAt,
        currentPeriodEnd: this.currentPeriodEnd,
      };
    },
  };
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Maria Santos',
    role: 'admin',
    barangay: expiredBarangay,
  };

  assert.equal(hasActiveSubscription(expiredBarangay), false);

  let programCreated = false;
  AidProgram.create = async (data) => {
    programCreated = true;
    return {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      toObject() { return { ...this }; },
    };
  };

  const programBody = {
    title: 'Barangay livelihood aid',
    description: 'Financial assistance for residents.',
    eligibility: 'Registered residents of Washington.',
    slots: 10,
    deadline: new Date(daysFromNow(10)).toISOString(),
    category: 'barangay',
    status: 'active',
    assistanceType: 'cash',
    assistanceValue: 1000,
  };

  const blockedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, blockedProgram);
  assert.equal(blockedProgram.statusCode, 403);
  assert.equal(blockedProgram.body.message, TRIAL_EXPIRED_MESSAGE);
  assert.equal(programCreated, false);

  const blockedStatus = responseRecorder();
  await invoke(updateApplicationStatus, {
    user: admin,
    params: { id: String(new mongoose.Types.ObjectId()) },
    body: { status: 'approved' },
  }, blockedStatus);
  assert.equal(blockedStatus.statusCode, 403);
  assert.equal(blockedStatus.body.message, TRIAL_EXPIRED_MESSAGE);

  let createdInvoice = null;
  Barangay.findById = async () => expiredBarangay;
  SubscriptionInvoice.create = async (data) => {
    createdInvoice = { ...data, _id: new mongoose.Types.ObjectId() };
    return createdInvoice;
  };

  const checkout = responseRecorder();
  await invoke(checkoutSubscription, {
    user: admin,
    body: { paymentMethod: 'Maya', referenceNo: 'MAYA-0001' },
  }, checkout);

  assert.equal(checkout.statusCode, 200);
  assert.equal(checkout.body.data.subscription.plan, 'standard');
  assert.equal(checkout.body.data.subscription.subscriptionStatus, 'active');
  assert.equal(checkout.body.data.isActive, true);
  assert.equal(expiredBarangay.saved, true);
  assert.equal(hasActiveSubscription(expiredBarangay), true);
  assert.equal(checkout.body.data.invoice.amount, 250);
  assert.equal(createdInvoice.paymentMethod, 'Maya');
  assert.ok(expiredBarangay.currentPeriodEnd.getTime() > daysFromNow(29));

  const allowedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, allowedProgram);
  assert.equal(allowedProgram.statusCode, 201);
  assert.equal(programCreated, true);
});
