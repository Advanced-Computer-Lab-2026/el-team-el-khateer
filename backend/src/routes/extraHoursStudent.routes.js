const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const {
  listMyRequests,
  getRequest,
  listStudentRequests,
  chooseSettlementOption,
  confirmDeferral,
  listMySettlements,
  listAdvisorRequests,
} = require('../controllers/extraHoursStudent.controller');

// Owner: M3   |   Requirements: 88, 90, 92, 95, 97
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Reqs 88, 95: the advising student's own extra-hours requests, with status and decision history.
router.get('/mine', protect, authorizeStudentType('advising'), listMyRequests);

// Req 97: my payment attempts and deferred charges, each with its settlement option and status.
router.get('/mine/settlements', protect, authorizeStudentType('advising'), listMySettlements);

// Reqs 95, 96: the requests the signed-in advisor made (status, decision history, withdrawable).
router.get('/advisor/mine', protect, authorize('advisor'), listAdvisorRequests);

// Req 95: one student's requests, for that student's current advisor or a coordinator (Student Details page).
router.get('/student/:studentId', protect, authorize('advisor', 'coordinator'), listStudentRequests);

// Reqs 88, 95: one request (itemized cost + status and decision history).
// Allowed: the student it belongs to, their advisor, and the coordinator (checked in the controller).
router.get('/:id', protect, authorize('student', 'advisor', 'coordinator'), getRequest);

// Req 90: the advising student chooses "pay now" or "next installment" (status stays Awaiting Payment Choice).
router.patch('/:id/settlement-option', protect, authorizeStudentType('advising'), chooseSettlementOption);

// Req 92: the advising student confirms adding the amount to the next installment (creates a deferred charge).
router.post('/:id/defer', protect, authorizeStudentType('advising'), confirmDeferral);

module.exports = router;