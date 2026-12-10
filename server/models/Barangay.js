const mongoose = require('mongoose');

const barangaySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  city: { type: String, required: true, default: 'Surigao City' },
  province: { type: String, required: true, default: 'Surigao del Norte' },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

module.exports = mongoose.model('Barangay', barangaySchema);
