const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/mandatoryRemovals.controller');

// Owner: M10   |   Requirements: 64, 65, 66, 67, 68, 69
// Do NOT edit app.js - this file is already mounted at /api/mandatory-removals.
router.use(protect);

// Req 64: the advisor requests the removal of a mandatory course.
router.get('/schedule/:scheduleId', authorize('advisor', 'coordinator'), controller.getOptions);
router.post('/', authorize('advisor'), controller.createRequest);

// Reqs 65-67: the coordinator views, searches (student ID, course code, advisor name or email)
// and filters (advisor, status, submission date) all removal requests.
router.get('/', authorize('coordinator'), controller.listRequests);

// Req 68: the details of one request. Req 69: approve or reject it with a response note.
router.get('/:id', authorize('coordinator'), controller.getRequest);
router.patch('/:id/decision', authorize('coordinator'), controller.decideRequest);

module.exports = router;
