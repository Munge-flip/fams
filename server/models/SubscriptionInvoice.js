const mongoose = require('mongoose');

const subscriptionInvoiceSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true, unique: true },
  barangay: { type: mongoose.Schema.Types.ObjectId, ref: 'Barangay', required: true },
  plan: { type: String, default: 'standard' },
  amount: { type: Number, required: true },
  maxResidents: { type: Number, required: true },
  maxPrograms: { type: Number, required: true },
  paymentMethod: { type: String, enum: ['GCash', 'Maya', 'Bank Transfer'], required: true },
  referenceNo: { type: String, required: true },
  status: { type: String, enum: ['paid'], default: 'paid' },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  paidAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('SubscriptionInvoice', subscriptionInvoiceSchema);
