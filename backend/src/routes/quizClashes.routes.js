const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getMyClashes, reportClash, listClashes, decideClash } = require('../controllers/quizClash.controller');

// Owner: Reem | Sprint 3 feature: Quiz Clash Response. Mounted in app.js at /api/quiz-clashes.
const student = [protect, authorize('student')];
const coordinator = [protect, authorize('coordinator')];

router.get('/me', student, getMyClashes); // clashes on my quiz calendar + answers + my makeups
router.post('/', student, reportClash); // { quizIds: [a, b], message }
router.get('/', coordinator, listClashes); // ?status=open|resolved
router.patch('/:id/decision', coordinator, decideClash); // answer once for everyone taking both courses

module.exports = router;
