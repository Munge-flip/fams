const mongoose = require('mongoose');
const { TRIAL_DAYS, TRIAL_MAX_PROGRAMS, TRIAL_MAX_RESIDENTS } = require('../utils/subscription');

const barangaySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  city: { type: String, required: true, default: 'Surigao City' },
  province: { type: String, required: true, default: 'Surigao del Norte' },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  plan: { type: String, enum: ['trial', 'standard'], default: 'trial' },
  subscriptionStatus: { type: String, enum: ['trialing', 'active', 'expired'], default: 'trialing' },
  trialEndsAt: { type: Date, default: () => new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000) },
  currentPeriodEnd: { type: Date, default: null },
  maxResidents: { type: Number, default: TRIAL_MAX_RESIDENTS },
  maxPrograms: { type: Number, default: TRIAL_MAX_PROGRAMS },
  monthlyPrice: { type: Number, default: 0 },
});

module.exports = mongoose.model('Barangay', barangaySchema);
