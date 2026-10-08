const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getAcademicHistory,
  downloadTranscriptPdf,
} = require('../controllers/history.controller');

// Owner: M10 | Academic History
router.get(
  '/:studentId/transcript-pdf',
  protect,
  authorize('student', 'advisor', 'coordinator', 'administrator'),
  downloadTranscriptPdf
);

router.get(
  '/:studentId',
  protect,
  authorize('student', 'advisor', 'coordinator', 'administrator'),
  getAcademicHistory
);

module.exports = router;