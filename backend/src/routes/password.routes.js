const express = require('express');
const router = express.Router();
const {
  requestOtp,
  verifyOtp,
  resetPassword,
} = require('../controllers/password.controller');

// Owner: M2   |   Requirements: 2
router.post('/request-otp', requestOtp);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);

module.exports = router;