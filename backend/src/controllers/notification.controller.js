const notificationService = require('../services/notificationService');
const { HttpError } = require('../middleware/errorHandler');

/**
 * Every handler acts on req.user only (set by `protect`), so a user can never
 * read or change someone else's notifications (Req 5).
 * Errors go to next(err) and are formatted by middleware/errorHandler.js.
 */

// GET /api/notifications?unread=true&page=1&limit=20
exports.list = async (req, res, next) => {
  try {
    const data = await notificationService.getUserNotifications(req.user._id, {
      unreadOnly: req.query.unread === 'true',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
};

// GET /api/notifications/unread-count
exports.unreadCount = async (req, res, next) => {
  try {
    const unreadCount = await notificationService.getUnreadCount(req.user._id);
    res.json({ unreadCount });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/notifications/:id/read
exports.markRead = async (req, res, next) => {
  try {
    const notification = await notificationService.markAsRead(req.user._id, req.params.id);
    if (!notification) throw new HttpError(404, 'Notification not found');
    res.json(notification);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/notifications/read-all
exports.markAllRead = async (req, res, next) => {
  try {
    const updated = await notificationService.markAllAsRead(req.user._id);
    res.json({ updated });
  } catch (err) {
    next(err);
  }
};
