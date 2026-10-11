const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listTerms, getCurrent, getTerm, createTerm, updateTerm } = require('../controllers/term.controller');

// Owner: M6   |   Requirements: 16, 17
// Reading terms is open to every logged-in role (offerings, schedules and requests all need them).
router.get('/', protect, listTerms);
router.get('/current', protect, getCurrent); // must stay above '/:id'
router.get('/:id', protect, getTerm);
router.post('/', protect, authorize('administrator'), createTerm);
router.put('/:id', protect, authorize('administrator'), updateTerm);

module.exports = router;
