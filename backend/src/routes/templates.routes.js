const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getAvailableOfferings,
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
} = require('../controllers/template.controller');

// Owner: M8   |   Requirements: 28, 29 (and 30 later)
// Keep '/available-offerings' above '/:id'.
router.get('/available-offerings', protect, authorize('coordinator'), getAvailableOfferings);
router.get('/', protect, authorize('coordinator'), listTemplates);
router.post('/', protect, authorize('coordinator'), createTemplate); // req 28
router.get('/:id', protect, authorize('coordinator'), getTemplate);
router.put('/:id', protect, authorize('coordinator'), updateTemplate); // req 29

module.exports = router;