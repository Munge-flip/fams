const express = require('express');
const { listBarangays, registerBarangay } = require('../controllers/barangayController');
const { registerLimiter } = require('../middleware/rateLimit');

const router = express.Router();

router.get('/', listBarangays);
router.post('/register', registerLimiter, registerBarangay);

module.exports = router;
