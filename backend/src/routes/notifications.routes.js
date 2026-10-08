const express = require('express');
const { protect } = require('../middleware/auth');
const controller = require('../controllers/notification.controller');

const router = express.Router();

// Mounted in app.js at /api/notifications (already there, Req 5).
// Every role can see its own notifications, so logging in is the only gate.
router.use(protect);

router.get('/', controller.list);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', controller.markAllRead);
router.patch('/:id/read', controller.markRead);

module.exports = router;
