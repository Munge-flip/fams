const express = require('express');
const {
  checkoutSubscription,
  getSubscription,
  getUser,
  listProgramBeneficiaries,
  listUsers,
  verifyUser,
} = require('../controllers/adminController');
const { authorize, protect } = require('../middleware/auth');

const router = express.Router();

router.get('/users', protect, authorize('admin'), listUsers);
router.get('/users/:id', protect, authorize('admin'), getUser);
router.patch('/users/:id/verify', protect, authorize('admin'), verifyUser);
router.get('/programs/:id/beneficiaries', protect, authorize('admin'), listProgramBeneficiaries);
router.get('/subscription', protect, authorize('admin'), getSubscription);
router.post('/subscription/checkout', protect, authorize('admin'), checkoutSubscription);

module.exports = router;
