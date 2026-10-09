const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { historyAccess } = require('../middleware/historyAccess');
const {
  getAcademicHistory,
  downloadTranscriptPdf,
} = require('../controllers/history.controller');

// Owner: M10 | Academic History
// Advising students see only their own; advisors and coordinators see any advising student.
router.get(
  '/:studentId/transcript-pdf',
  protect,
  authorize('student', 'advisor', 'coordinator'),
  historyAccess,
  downloadTranscriptPdf
);

router.get(
  '/:studentId',
  protect,
  authorize('student', 'advisor', 'coordinator'),
  historyAccess,
  getAcademicHistory
);

module.exports = router;
