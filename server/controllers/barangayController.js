const Barangay = require('../models/Barangay');
const asyncHandler = require('../utils/asyncHandler');
const { SURIGAO_CITY_BARANGAYS, syncSurigaoBarangays } = require('../utils/syncBarangays');

const ACTIVE_BARANGAY_TARGET = SURIGAO_CITY_BARANGAYS.length;

// Public on purpose: the registration form needs the dropdown before an account exists.
// A fresh deployment starts with an empty collection, so the first request seeds it.
const listBarangays = asyncHandler(async (req, res) => {
  const activeCount = await Barangay.countDocuments({ status: 'active' });
  if (activeCount < ACTIVE_BARANGAY_TARGET) {
    await syncSurigaoBarangays();
  }

  const barangays = await Barangay.find({ status: 'active' })
    .sort({ name: 1 })
    .select('name city province');

  return res.status(200).json({ success: true, data: barangays });
});

module.exports = { listBarangays };
