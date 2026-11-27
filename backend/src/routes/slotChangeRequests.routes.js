const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorizeStudentType } = require('../middleware/roles');
const {
  getEligibleSlots,
  createSlotChangeRequest,
  getMySlotChangeRequests,
  withdrawSlotChangeRequest,
} = require('../controllers/slotChangeRequests.controller');

// Owner: M9   |   Requirements: 40, 41, 42
// Already mounted in app.js at /api/slot-change-requests - do NOT edit app.js.
const advisingOnly = [protect, authorizeStudentType('advising')];

router.get('/eligible', advisingOnly, getEligibleSlots); // slots the student can ask to change (for the Req 40 screen)
router.post('/', advisingOnly, createSlotChangeRequest); // 40
router.get('/me', advisingOnly, getMySlotChangeRequests); // 41
router.patch('/:id/withdraw', advisingOnly, withdrawSlotChangeRequest); // 42

module.exports = router;