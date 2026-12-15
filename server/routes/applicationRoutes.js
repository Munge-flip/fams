const express = require('express');
const {
  cancelApplication,
  createApplication,
  getApplication,
  listApplications,
  updateApplicationStatus,
} = require('../controllers/applicationController');
const { authorize, protect } = require('../middleware/auth');

const router = express.Router();

router.get('/', protect, listApplications);
router.get('/:id', protect, getApplication);
router.post('/', protect, authorize('resident'), createApplication);
router.put('/:id/status', protect, authorize('admin'), updateApplicationStatus);
router.patch('/:id/status', protect, authorize('admin'), updateApplicationStatus);

module.exports = router;
