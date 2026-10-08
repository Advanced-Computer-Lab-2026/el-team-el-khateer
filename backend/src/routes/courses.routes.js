const courseImportController = require('../controllers/courseImport.controller');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  listCourses, getCourse, createCourse, updateCourse, deleteCourse,
} = require('../controllers/course.controller');

// Owner: M6 (18-21) + M7 (128 CSV import)   |   Requirements: 18, 19, 20, 21, 128
// Reading the catalogue is open to every logged-in role (offerings, history and plans all need it).
// M7: add the import route (e.g. POST /import) ABOVE the '/:id' routes so it is not read as an id.
router.get('/', protect, listCourses);
router.post('/', protect, authorize('administrator'), createCourse);
router.post('/import', protect, authorize('administrator'), upload.single('file'),
  courseImportController.importCourses);
router.get('/:id', protect, getCourse);
router.put('/:id', protect, authorize('administrator'), updateCourse);
router.delete('/:id', protect, authorize('administrator'), deleteCourse);

module.exports = router;
