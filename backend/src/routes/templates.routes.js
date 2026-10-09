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
const {
  assignStudents,
  getGroupStudents,
  getAssignableStudents,
} = require('../controllers/groupAssignment.controller');

// Owner: M8   |   Requirements: 28, 29, 30
// Keep the fixed paths above '/:id'.
router.get('/available-offerings', protect, authorize('coordinator'), getAvailableOfferings);
router.get('/assignable-students', protect, authorize('coordinator'), getAssignableStudents); // req 30
router.get('/', protect, authorize('coordinator'), listTemplates);
router.post('/', protect, authorize('coordinator'), createTemplate); // req 28
router.get('/:id', protect, authorize('coordinator'), getTemplate);
router.put('/:id', protect, authorize('coordinator'), updateTemplate); // req 29
router.get('/:id/students', protect, authorize('coordinator'), getGroupStudents); // req 30
router.post('/:id/assign', protect, authorize('coordinator'), assignStudents); // req 30

module.exports = router;