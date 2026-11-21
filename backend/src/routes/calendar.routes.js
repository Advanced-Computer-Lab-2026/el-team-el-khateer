const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getStatus,
  getConnectUrl,
  handleCallback,
  syncSchedule,
  removeEvents,
  disconnect,
} = require('../controllers/calendar.controller');

// Owner: M9   |   Requirement: 116 (calendar sync with Google Calendar through OAuth)
// Already mounted in app.js at /api/calendar - do NOT edit app.js.
router.get('/status', protect, getStatus); // connected? last sync? (for the page)
router.get('/google/connect', protect, getConnectUrl); // returns the Google sign-in address
router.get('/google/callback', handleCallback); // PUBLIC on purpose: Google redirects the browser here (checked with a signed state)
router.post('/google/sync', protect, syncSchedule); // create / update the recurring events
router.post('/google/remove', protect, removeEvents); // delete the events this app created
router.post('/google/disconnect', protect, disconnect); // remove events, revoke access, delete tokens

module.exports = router;