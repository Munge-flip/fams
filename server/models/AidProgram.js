const mongoose = require('mongoose');

const aidProgramSchema = new mongoose.Schema({
  title: String,
  description: String,
  eligibility: String,
  slots: Number,
  deadline: Date,
  category: { type: String, enum: ['scholarship', 'barangay', 'emergency'] },
  status: { type: String, enum: ['active', 'closed'] },
  assistanceType: { type: String, enum: ['cash', 'food'] },
  assistanceValue: { type: mongoose.Schema.Types.Mixed },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  barangay: { type: mongoose.Schema.Types.ObjectId, ref: 'Barangay', required: true },
  createdAt: { type: Date, default: Date.now },
  releaseDetails: {
    date: Date,
    timeStart: String,
    timeEnd: String,
    location: String,
    instructions: String,
  },
});

module.exports = mongoose.model('AidProgram', aidProgramSchema);
