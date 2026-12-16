// Regression tests for readable barangayName on aid programs.
// Uses stubbed Mongoose models so it needs no database; run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRE = '1h';

const Barangay = require('./models/Barangay');
const AidProgram = require('./models/AidProgram');
const { createProgram } = require('./controllers/programController');

const responseRecorder = () => {
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  return {
    statusCode: 200,
    body: undefined,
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
  };
};

const invoke = async (handler, req, res) => {
  handler(req, res, (error) => res.fail(error));
  await Promise.race([res.done, new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (res.error) throw res.error;
  assert.notEqual(res.body, undefined, 'handler did not respond');
};

const programBody = {
  title: 'Barangay livelihood aid',
  description: 'Financial assistance for residents.',
  eligibility: 'Registered residents of the barangay.',
  slots: 10,
  deadline: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
  category: 'barangay',
  status: 'active',
  assistanceType: 'cash',
  assistanceValue: 1000,
};

test('creating an aid program stores both barangay ObjectId and readable barangayName', async () => {
  let captured = null;
  AidProgram.countDocuments = async () => 0;
  AidProgram.create = async (data) => {
    captured = data;
    return {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      toObject() { return { ...this }; },
    };
  };

  for (const name of ['Washington', 'Mabuhay']) {
    const barangayId = new mongoose.Types.ObjectId();
    const admin = {
      _id: new mongoose.Types.ObjectId(),
      role: 'admin',
      barangay: {
        _id: barangayId,
        name,
        subscriptionStatus: 'active',
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    };

    const res = responseRecorder();
    await invoke(createProgram, { user: admin, body: programBody }, res);

    assert.equal(res.statusCode, 201);
    assert.ok(mongoose.isValidObjectId(captured.barangay));
    assert.equal(String(captured.barangay), String(barangayId));
    assert.equal(captured.barangayName, name);
  }
});

test('AidProgram pre-validate hook resolves barangayName from the barangay reference', async () => {
  const barangayId = new mongoose.Types.ObjectId();
  let lookedUp = null;
  Barangay.findById = async (id) => {
    lookedUp = id;
    return { _id: id, name: 'Mabuhay' };
  };

  const program = new AidProgram({
    title: 'SK Mabuhay education aid',
    barangay: barangayId,
  });
  await program.validate();

  assert.equal(String(lookedUp), String(barangayId));
  assert.equal(program.barangayName, 'Mabuhay');
});
