// Owner: M10 - Requirement 55 - Transcript
const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getTranscript } = require('../controllers/transcript.controller');

router.get(
  '/:studentId',
  protect,
  authorize('student', 'advisor', 'coordinator'),
  getTranscript
);

module.exports = router;