// Regression tests for the resident-only role, `released` status, and barangay tenancy.
// Uses stubbed Mongoose models so it needs no database; run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRE = '1h';

const validation = require('./utils/validation');
// Registration would otherwise need DNS; the shape of the created account is what matters here.
validation.validateEmailDomain = async () => null;

const User = require('./models/User');
const Barangay = require('./models/Barangay');
const AidProgram = require('./models/AidProgram');
const Application = require('./models/Application');
const Document = require('./models/Document');
const authController = require('./controllers/authController');
const applicationController = require('./controllers/applicationController');
const programController = require('./controllers/programController');
const adminController = require('./controllers/adminController');
const { listBarangays } = require('./controllers/barangayController');
const { SURIGAO_CITY_BARANGAYS } = require('./utils/syncBarangays');
const {
  applicationStatuses,
  applicationTransitions,
} = require('./utils/applicationStatus');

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
    clearCookie() {},
  };
};

const request = (body) => ({ body, cookies: {}, get: () => undefined });

// asyncHandler does not return the handler's promise, so wait for the response instead.
const invoke = async (handler, req, res) => {
  handler(req, res, (error) => res.fail(error));
  await Promise.race([res.done, new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (res.error) throw res.error;
  assert.notEqual(res.body, undefined, 'handler did not respond');
};

// Mongoose query chains end in a thenable, so each stubbed method returns the same promise.
const chainable = (value) => {
  const promise = Promise.resolve(value);
  for (const method of ['select', 'populate', 'distinct', 'sort']) {
    promise[method] = () => promise;
  }
  return promise;
};

const washingtonId = new mongoose.Types.ObjectId();
const lunaId = new mongoose.Types.ObjectId();
const lunaProgramId = new mongoose.Types.ObjectId();
const washingtonProgramId = new mongoose.Types.ObjectId();
const lunaApplicationId = new mongoose.Types.ObjectId();
const lunaUserId = new mongoose.Types.ObjectId();
const documentId = new mongoose.Types.ObjectId();

const loginPassword = 'Resident1!';
const loginHash = bcrypt.hashSync(loginPassword, 4);
const loginUser = {
  _id: new mongoose.Types.ObjectId(),
  name: 'Juan Dela Cruz',
  email: 'juan@example.com',
  role: 'resident',
  barangay: { _id: washingtonId, name: 'Washington' },
  password: loginHash,
  async populate() { return this; },
  toObject() {
    const { password, ...safe } = this;
    return safe;
  },
};

test('registration creates a resident account and rejects student fields', async () => {
  let created = null;
  Barangay.findOne = async () => ({ _id: washingtonId, name: 'Washington', status: 'active' });
  User.countDocuments = async () => 0;
  User.findOne = (query) => chainable(query.email === loginUser.email ? loginUser : null);
  User.create = async (data) => {
    created = data;
    const document = {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      async populate() {
        this.barangay = { _id: data.barangay, name: 'Washington' };
        return this;
      },
      toObject() { return { ...this }; },
    };
    return document;
  };

  const res = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'maria@example.com',
    password: loginPassword,
    barangay: String(washingtonId),
    contactNo: '09171234567',
  }), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(created.role, 'resident');
  assert.equal(String(created.barangay), String(washingtonId));
  assert.equal(res.body.data.barangay.name, 'Washington');
  for (const field of ['studentID', 'course', 'yearLevel', 'school']) {
    assert.equal(Object.hasOwn(created, field), false, `${field} must not be stored`);
  }

  const missingBarangay = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'maria@example.com',
    password: loginPassword,
  }), missingBarangay);
  assert.equal(missingBarangay.statusCode, 400);
  assert.match(missingBarangay.body.message, /barangay/i);

  const rejected = responseRecorder();
  await invoke(authController.register, request({
    name: 'Maria Santos',
    email: 'maria@example.com',
    password: loginPassword,
    barangay: String(washingtonId),
    studentID: '2021-00123',
  }), rejected);
  assert.equal(rejected.statusCode, 400);
  assert.match(rejected.body.message, /Unexpected field: studentID/);
});

test('login rejects a student ID and accepts email plus password', async () => {
  User.findOne = (query) => chainable(query.email === loginUser.email ? loginUser : null);

  const identifierOnly = responseRecorder();
  await invoke(authController.login, request({ identifier: '2021-00123', password: loginPassword }), identifierOnly);
  assert.equal(identifierOnly.statusCode, 400);

  const studentIdAsEmail = responseRecorder();
  await invoke(authController.login, request({ email: '2021-00123', password: loginPassword }), studentIdAsEmail);
  assert.equal(studentIdAsEmail.statusCode, 401);

  const accepted = responseRecorder();
  await invoke(authController.login, request({ email: 'JUAN@example.com', password: loginPassword }), accepted);
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.body.data.email, 'juan@example.com');
  assert.equal(accepted.body.data.password, undefined);
});

test('application status moves approved -> released -> approved', async () => {
  assert.deepEqual(applicationTransitions.approved, ['released']);
  assert.deepEqual(applicationTransitions.released, ['approved']);
  assert.equal(applicationStatuses.includes('cash_released'), false);

  const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', barangay: { _id: washingtonId, name: 'Washington' } };
  let current = { status: 'approved' };
  AidProgram.findOne = async () => ({ _id: lunaProgramId, slots: 10 });
  Application.findById = async () => ({
    ...current,
    program: lunaProgramId,
    async save() { this.saved = true; },
    async populate() { return this; },
  });

  const toReleased = responseRecorder();
  await invoke(applicationController.updateApplicationStatus, {
    user: admin,
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { status: 'released' },
  }, toReleased);
  assert.equal(toReleased.statusCode, 200);
  assert.equal(toReleased.body.data.status, 'released');

  current = { status: 'released' };
  const backToApproved = responseRecorder();
  await invoke(applicationController.updateApplicationStatus, {
    user: admin,
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { status: 'approved' },
  }, backToApproved);
  assert.equal(backToApproved.statusCode, 200);
  assert.equal(backToApproved.body.data.status, 'approved');
});

test('a Luna resident sees only Luna programs and cannot apply to a Washington program', async () => {
  const lunaResident = {
    _id: new mongoose.Types.ObjectId(),
    role: 'resident',
    verificationStatus: 'verified',
    barangay: { _id: lunaId, name: 'Luna' },
  };
  const lunaProgram = {
    _id: lunaProgramId,
    title: 'Luna livelihood aid',
    barangay: lunaId,
    toObject() { return { ...this }; },
  };

  let programQuery = null;
  AidProgram.find = (query) => {
    programQuery = query;
    return { sort: async () => [lunaProgram] };
  };
  Application.aggregate = async () => [];

  const listing = responseRecorder();
  await invoke(programController.listPrograms, { user: lunaResident }, listing);
  assert.equal(listing.statusCode, 200);
  assert.equal(String(programQuery.barangay), String(lunaId));
  assert.deepEqual(listing.body.data.map((program) => program._id), [lunaProgram._id]);

  Document.find = async () => [{ _id: documentId }];
  AidProgram.findOne = async () => null;
  let applicationCreated = false;
  Application.create = async () => { applicationCreated = true; };

  const apply = responseRecorder();
  await invoke(applicationController.createApplication, {
    user: lunaResident,
    body: {
      program: String(washingtonProgramId),
      personalInfo: { fullName: 'Maria Santos', address: 'Purok 1', contactNo: '09171234567' },
      documents: [String(documentId)],
    },
  }, apply);

  assert.equal(apply.statusCode, 404);
  assert.equal(applicationCreated, false);
});

test('a Washington admin cannot read or mutate Luna records', async () => {
  const washingtonAdmin = {
    _id: new mongoose.Types.ObjectId(),
    role: 'admin',
    barangay: { _id: washingtonId, name: 'Washington' },
  };

  // Every tenant-scoped query filters by Washington, so a Luna id resolves to nothing.
  AidProgram.findOne = async () => null;
  AidProgram.findOneAndUpdate = async () => null;
  User.findOne = () => chainable(null);
  Application.findOne = () => chainable(null);
  Application.findById = async () => ({ _id: lunaApplicationId, program: lunaProgramId });

  const readProgram = responseRecorder();
  await invoke(programController.getProgram, { user: washingtonAdmin, params: { id: String(lunaProgramId) } }, readProgram);
  assert.equal(readProgram.statusCode, 404);

  const updateProgram = responseRecorder();
  await invoke(programController.updateProgram, {
    user: washingtonAdmin,
    params: { id: String(lunaProgramId) },
    body: { title: 'Hijacked program' },
  }, updateProgram);
  assert.equal(updateProgram.statusCode, 404);

  const deleteProgram = responseRecorder();
  await invoke(programController.deleteProgram, { user: washingtonAdmin, params: { id: String(lunaProgramId) } }, deleteProgram);
  assert.equal(deleteProgram.statusCode, 404);

  AidProgram.find = () => chainable([lunaProgramId]);
  const readApplication = responseRecorder();
  await invoke(applicationController.getApplication, {
    user: washingtonAdmin,
    params: { id: String(lunaApplicationId) },
  }, readApplication);
  assert.equal(readApplication.statusCode, 404);

  const mutateApplication = responseRecorder();
  await invoke(applicationController.updateApplicationStatus, {
    user: washingtonAdmin,
    params: { id: String(lunaApplicationId) },
    body: { status: 'approved' },
  }, mutateApplication);
  assert.equal(mutateApplication.statusCode, 404);

  const readUser = responseRecorder();
  await invoke(adminController.getUser, { user: washingtonAdmin, params: { id: String(lunaUserId) } }, readUser);
  assert.equal(readUser.statusCode, 404);

  const verifyUser = responseRecorder();
  await invoke(adminController.verifyUser, {
    user: washingtonAdmin,
    params: { id: String(lunaUserId) },
    body: { status: 'verified' },
  }, verifyUser);
  assert.equal(verifyUser.statusCode, 404);
});

test('barangay listing seeds all 54 Surigao City barangays alphabetically', async () => {
  assert.equal(SURIGAO_CITY_BARANGAYS.length, 54);
  assert.equal(new Set(SURIGAO_CITY_BARANGAYS).size, 54);
  for (const name of ['Washington', 'Luna', 'Taft']) {
    assert.ok(SURIGAO_CITY_BARANGAYS.includes(name), `${name} must be in the fallback list`);
  }

  const sorted = [...SURIGAO_CITY_BARANGAYS].sort();
  let synced = [];
  Barangay.countDocuments = async () => 0;
  Barangay.bulkWrite = async (operations) => {
    synced = operations.map((operation) => operation.updateOne.filter.name);
    return { upsertedCount: 0 };
  };
  Barangay.find = () => chainable(sorted.map((name, index) => ({
    _id: `barangay-${index}`,
    name,
    city: 'Surigao City',
    province: 'Surigao del Norte',
  })));

  // No seeded admin accounts exist in this fixture; the listing still computes hasAdmin.
  User.find = () => chainable([]);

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
  assert.equal(synced.length, 54);
  assert.equal(res.body.data.length, 54);
  assert.deepEqual(res.body.data.map((barangay) => barangay.name), sorted);
  assert.deepEqual(
    ['Washington', 'Luna', 'Taft'].filter((name) => res.body.data.some((barangay) => barangay.name === name)),
    ['Washington', 'Luna', 'Taft'],
  );
});
