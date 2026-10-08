const mongoose = require('mongoose');

/**
 * In-app notification (Req 5).
 * Every other requirement (13, 117-121) ends up creating one of these.
 */
const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Event key from services/notificationService.js, e.g. 'SWAP_COMPLETED'
    type: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },

    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },

    // Lets the UI link to the thing the notification is about
    related: {
      kind: { type: String }, // 'swap' | 'slotChange' | 'schedule' | 'extraHours' | ...
      id: { type: String },
    },

    // Prevents duplicates for scheduled jobs (reminders, probation warning).
    // Stored as "<base key>:<recipientId>".
    dedupeKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Fast "my notifications, unread first / newest first" queries
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

// Unique only when a dedupeKey is actually set
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Notification', notificationSchema);
