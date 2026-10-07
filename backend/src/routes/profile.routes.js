const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
// const { authorize } = require('../middleware/roles');
const { getMyProfile } = require('../controllers/profile.controller');


// Owner: M3   |   Requirements: 4
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// GET /api/profile -> the logged-in user's own profile (any role, Req 4)
router.get('/', protect, getMyProfile);

module.exports = router;
