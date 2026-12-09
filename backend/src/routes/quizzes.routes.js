const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  getMyQuizzes,
  listCourses,
  listQuizzes,
  createQuiz,
  updateQuiz,
  cancelQuiz,
} = require('../controllers/quiz.controller');

// Owner: Reem | Sprint 3 feature: Quiz Calendar. Mounted in app.js at /api/quizzes.
const coordinator = [protect, authorize('coordinator')];

router.get('/me', protect, authorize('student'), getMyQuizzes); // student: my quiz calendar (both student types)
router.get('/courses', coordinator, listCourses); // course picker + how many students each course has
router.get('/', coordinator, listQuizzes); // ?term=&course=
router.post('/', coordinator, createQuiz); // enter a quiz once -> every affected student is notified
router.put('/:id', coordinator, updateQuiz); // change date / time / room -> students notified
router.patch('/:id/cancel', coordinator, cancelQuiz); // { reason } -> students notified

module.exports = router;
