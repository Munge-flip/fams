// Regression tests for barangay onboarding and SaaS subscription billing.
// Uses stubbed Mongoose models so it needs no database; run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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
const authController = require('./controllers/authController');
const { registerBarangay } = require('./controllers/barangayController');
const { checkoutSubscription, getSubscription } = require('./controllers/adminController');
const { createProgram } = require('./controllers/programController');
const { updateApplicationStatus } = require('./controllers/applicationController');
const {
  TRIAL_EXPIRED_MESSAGE,
  calculateStandardPrice,
  getEffectiveLimits,
  hasActiveSubscription,
} = require('./utils/subscription');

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

const makeBarangay = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  name: 'Washington',
  city: 'Surigao City',
  province: 'Surigao del Norte',
  status: 'active',
  plan: 'trial',
  subscriptionStatus: 'trialing',
  trialEndsAt: new Date(daysFromNow(5)),
  currentPeriodEnd: null,
  maxResidents: 15,
  maxPrograms: 2,
  monthlyPrice: 0,
  saved: false,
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
      maxResidents: this.maxResidents,
      maxPrograms: this.maxPrograms,
      monthlyPrice: this.monthlyPrice,
    };
  },
  ...overrides,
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

test('POST /api/barangays/register creates a 7-day trial tenant with trial limits and signs the admin in', async () => {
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
  assert.equal(created.getBarangay().maxResidents, 15);
  assert.equal(created.getBarangay().maxPrograms, 2);
  assert.equal(created.getBarangay().monthlyPrice, 0);
  assert.ok(
    created.getBarangay().trialEndsAt.getTime() > daysFromNow(6)
    && created.getBarangay().trialEndsAt.getTime() < daysFromNow(8),
    'trial should end in 7 days',
  );
  assert.equal(await bcrypt.compare('AdminPass1!', created.getUser().password), true);
  assert.equal(created.getInvoice(), null);
  assert.equal(res.cookies[0].name, 'fams_token');
});

test('POST /api/barangays/register creates a paid Barangay Standard tenant with a ₱299 invoice', async () => {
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
  assert.equal(created.getBarangay().maxResidents, 50);
  assert.equal(created.getBarangay().maxPrograms, 3);
  assert.equal(created.getBarangay().monthlyPrice, 299);
  assert.ok(
    created.getBarangay().currentPeriodEnd.getTime() > daysFromNow(29)
    && created.getBarangay().currentPeriodEnd.getTime() < daysFromNow(31),
    'paid period should run for 30 days',
  );
  assert.equal(res.cookies[0].name, 'fams_token');

  const invoice = created.getInvoice();
  assert.ok(invoice, 'a standard subscription must record an invoice');
  assert.match(invoice.invoiceNumber, /^INV-\d{4}-\d{4}$/);
  assert.equal(invoice.amount, 299);
  assert.equal(invoice.maxResidents, 50);
  assert.equal(invoice.maxPrograms, 3);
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

test('POST /api/barangays/register charges add-on prices for expanded Standard limits', async () => {
  const created = stubOnboardingModels();

  const res = responseRecorder();
  await invoke(registerBarangay, request({
    ...baseRegistration,
    email: 'expanded-admin@example.com',
    selectedPlan: 'standard',
    maxResidents: 75,
    maxPrograms: 5,
    paymentMethod: 'Maya',
    referenceNo: 'MAYA-2026-0002',
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(created.getBarangay().maxResidents, 75);
  assert.equal(created.getBarangay().maxPrograms, 5);
  assert.equal(created.getBarangay().monthlyPrice, 449);
  assert.equal(created.getInvoice().amount, 449);
  assert.equal(created.getInvoice().maxResidents, 75);
  assert.equal(created.getInvoice().maxPrograms, 5);
});

test('Standard pricing is ₱299 base plus ₱50 per resident and program step', async () => {
  assert.equal(calculateStandardPrice({ maxResidents: 50, maxPrograms: 3 }), 299);
  assert.equal(calculateStandardPrice({ maxResidents: 75, maxPrograms: 3 }), 349);
  assert.equal(calculateStandardPrice({ maxResidents: 50, maxPrograms: 4 }), 349);
  assert.equal(calculateStandardPrice({ maxResidents: 75, maxPrograms: 4 }), 399);
  assert.equal(calculateStandardPrice({ maxResidents: 100, maxPrograms: 5 }), 499);
  assert.throws(() => calculateStandardPrice({ maxResidents: 25, maxPrograms: 3 }));
  assert.throws(() => calculateStandardPrice({ maxResidents: 60, maxPrograms: 3 }));
  assert.throws(() => calculateStandardPrice({ maxResidents: 50, maxPrograms: 2 }));
  assert.throws(() => calculateStandardPrice({ maxResidents: 50, maxPrograms: 3.5 }));

  assert.deepEqual(getEffectiveLimits({ plan: 'trial' }), {
    maxResidents: 15,
    maxPrograms: 2,
    monthlyPrice: 0,
  });
  assert.deepEqual(
    getEffectiveLimits({ plan: 'standard', maxResidents: 75, maxPrograms: 4, monthlyPrice: 399 }),
    { maxResidents: 75, maxPrograms: 4, monthlyPrice: 399 },
  );

  // The client /pricing page shares this exact calculator.
  const clientPricing = await import(pathToFileURL(path.join(__dirname, '../client/src/utils/subscription.js')).href);
  assert.equal(clientPricing.calculateStandardPrice({ maxResidents: 50, maxPrograms: 3 }), 299);
  assert.equal(clientPricing.calculateStandardPrice({ maxResidents: 75, maxPrograms: 3 }), 349);
  assert.equal(clientPricing.calculateStandardPrice({ maxResidents: 50, maxPrograms: 4 }), 349);
  assert.equal(clientPricing.calculateStandardPrice({ maxResidents: 100, maxPrograms: 5 }), 499);
});

test('an expired trial blocks admin writes until checkout activates Barangay Standard', async () => {
  const expiredBarangay = makeBarangay({
    trialEndsAt: new Date(daysFromNow(-1)),
  });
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
  assert.equal(checkout.body.data.subscription.maxResidents, 50);
  assert.equal(checkout.body.data.subscription.maxPrograms, 3);
  assert.equal(checkout.body.data.subscription.monthlyPrice, 299);
  assert.equal(checkout.body.data.isActive, true);
  assert.equal(expiredBarangay.saved, true);
  assert.equal(hasActiveSubscription(expiredBarangay), true);
  assert.equal(checkout.body.data.invoice.amount, 299);
  assert.equal(createdInvoice.maxResidents, 50);
  assert.equal(createdInvoice.maxPrograms, 3);
  assert.equal(createdInvoice.paymentMethod, 'Maya');
  assert.ok(expiredBarangay.currentPeriodEnd.getTime() > daysFromNow(29));

  AidProgram.countDocuments = async () => 0;
  const allowedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, allowedProgram);
  assert.equal(allowedProgram.statusCode, 201);
  assert.equal(programCreated, true);
});

test('trial quotas block resident signup at 15 and active programs at 2', async () => {
  const trialBarangay = makeBarangay({ name: 'Mabuhay' });

  Barangay.findOne = async () => trialBarangay;
  User.countDocuments = async () => 15;
  User.findOne = () => chainable(null);
  let userCreated = false;
  User.create = async () => { userCreated = true; };

  const blockedRegistration = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'resident@example.com',
    password: 'Resident1!',
    barangay: String(trialBarangay._id),
  }), blockedRegistration);
  assert.equal(blockedRegistration.statusCode, 403);
  assert.equal(
    blockedRegistration.body.message,
    'This barangay has reached its resident user limit. Please contact your barangay administrator.',
  );
  assert.equal(userCreated, false);

  const admin = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Mabuhay Admin',
    role: 'admin',
    barangay: trialBarangay,
  };
  AidProgram.countDocuments = async () => 2;
  let programCreated = false;
  AidProgram.create = async () => { programCreated = true; };

  const blockedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, blockedProgram);
  assert.equal(blockedProgram.statusCode, 403);
  assert.equal(
    blockedProgram.body.message,
    'You have reached your active aid program limit. Increase your program limit in Subscription & Billing.',
  );
  assert.equal(programCreated, false);
});

test('standard quotas block at maxResidents/maxPrograms until upgraded in admin subscription', async () => {
  const standardBarangay = makeBarangay({
    name: 'Washington',
    plan: 'standard',
    subscriptionStatus: 'active',
    trialEndsAt: new Date(daysFromNow(-10)),
    currentPeriodEnd: new Date(daysFromNow(20)),
    maxResidents: 75,
    maxPrograms: 4,
    monthlyPrice: 399,
  });

  Barangay.findOne = async () => standardBarangay;
  User.countDocuments = async () => 75;
  User.findOne = () => chainable(null);
  let userCreated = false;
  User.create = async () => { userCreated = true; };

  const blockedRegistration = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'resident@example.com',
    password: 'Resident1!',
    barangay: String(standardBarangay._id),
  }), blockedRegistration);
  assert.equal(blockedRegistration.statusCode, 403);
  assert.equal(blockedRegistration.body.message, 'This barangay has reached its resident user limit. Please contact your barangay administrator.');
  assert.equal(userCreated, false);

  const admin = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Washington Admin',
    role: 'admin',
    barangay: standardBarangay,
  };

  AidProgram.countDocuments = async () => 4;
  let programCreated = false;
  AidProgram.create = async () => { programCreated = true; };

  const blockedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, blockedProgram);
  assert.equal(blockedProgram.statusCode, 403);
  assert.equal(blockedProgram.body.message, 'You have reached your active aid program limit. Increase your program limit in Subscription & Billing.');
  assert.equal(programCreated, false);

  const existingInvoice = {
    _id: new mongoose.Types.ObjectId(),
    invoiceNumber: 'INV-2026-0001',
    amount: 399,
    maxResidents: 75,
    maxPrograms: 4,
  };
  SubscriptionInvoice.find = () => chainable([existingInvoice]);

  const subscriptionRes = responseRecorder();
  await invoke(getSubscription, { user: admin }, subscriptionRes);
  assert.equal(subscriptionRes.statusCode, 200);
  assert.equal(subscriptionRes.body.data.residentCount, 75);
  assert.equal(subscriptionRes.body.data.maxResidents, 75);
  assert.equal(subscriptionRes.body.data.activeProgramCount, 4);
  assert.equal(subscriptionRes.body.data.maxPrograms, 4);
  assert.equal(subscriptionRes.body.data.monthlyPrice, 399);
  assert.equal(subscriptionRes.body.data.subscription.maxResidents, 75);
  assert.equal(subscriptionRes.body.data.subscription.maxPrograms, 4);
  assert.equal(subscriptionRes.body.data.invoices.length, 1);

  let createdInvoice = null;
  SubscriptionInvoice.create = async (data) => {
    createdInvoice = { ...data, _id: new mongoose.Types.ObjectId() };
    return createdInvoice;
  };

  const checkout = responseRecorder();
  await invoke(checkoutSubscription, {
    user: admin,
    body: {
      maxResidents: 100,
      maxPrograms: 5,
      paymentMethod: 'GCash',
      referenceNo: 'GCASH-UPGRADE-0001',
    },
  }, checkout);

  assert.equal(checkout.statusCode, 200);
  assert.equal(standardBarangay.maxResidents, 100);
  assert.equal(standardBarangay.maxPrograms, 5);
  assert.equal(standardBarangay.monthlyPrice, 499);
  assert.equal(checkout.body.data.subscription.maxResidents, 100);
  assert.equal(checkout.body.data.subscription.maxPrograms, 5);
  assert.equal(checkout.body.data.subscription.monthlyPrice, 499);
  assert.equal(createdInvoice.amount, 499);
  assert.equal(createdInvoice.maxResidents, 100);
  assert.equal(createdInvoice.maxPrograms, 5);
  assert.equal(createdInvoice.paymentMethod, 'GCash');

  // Upgraded limits unlock the previously blocked resident signup and program creation.
  Barangay.findOne = async () => standardBarangay;
  User.countDocuments = async () => 75;
  User.findOne = () => chainable(null);
  stubUserCreate();

  const allowedRegistration = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'resident2@example.com',
    password: 'Resident1!',
    barangay: String(standardBarangay._id),
  }), allowedRegistration);
  assert.equal(allowedRegistration.statusCode, 201);

  AidProgram.countDocuments = async () => 4;
  let programUnlocked = false;
  AidProgram.create = async (data) => {
    programUnlocked = true;
    return {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      toObject() { return { ...this }; },
    };
  };

  const allowedProgram = responseRecorder();
  await invoke(createProgram, { user: admin, body: programBody }, allowedProgram);
  assert.equal(allowedProgram.statusCode, 201);
  assert.equal(programUnlocked, true);
});
