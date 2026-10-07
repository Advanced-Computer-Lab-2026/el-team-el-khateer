const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { login, logout } = require('../controllers/auth.controller');

// Owner: M1   |   Requirements: 1, 3, 10
router.post('/login', login);            // public
router.post('/logout', protect, logout); // any logged-in user

// feature/account-activation (req 10) will add: PATCH /users/:id/status

module.exports = router;