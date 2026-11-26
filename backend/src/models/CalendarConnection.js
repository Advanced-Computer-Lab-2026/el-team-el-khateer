const mongoose = require('mongoose');

// Owner: M9 | Requirement 116: a student's connection to a third-party calendar (Google Calendar, via OAuth).
// We store the OAuth tokens Google gave us, NEVER the calendar password (the student signs in on Google's own page).
// `events` remembers which Google events this app created, so a re-sync updates them (no duplicates)
// and "remove" deletes only those events, never anything else in the student's calendar.
const calendarConnectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['google'], default: 'google', required: true },

    accessToken: String,
    refreshToken: String,
    expiryDate: Number, // ms since epoch
    scope: String,

    events: [
      {
        _id: false,
        key: { type: String, required: true }, // `${scheduleId}:${slotId}`
        eventId: { type: String, required: true }, // Google's event id
      },
    ],
    lastSyncedAt: Date,
  },
  { timestamps: true }
);

// One connection per user per provider.
calendarConnectionSchema.index({ user: 1, provider: 1 }, { unique: true });

// Never send tokens to the browser.
calendarConnectionSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.accessToken;
    delete ret.refreshToken;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('CalendarConnection', calendarConnectionSchema);