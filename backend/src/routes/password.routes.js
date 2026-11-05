const express = require('express');
const controller = require('../controllers/password.controller');

const router = express.Router();

// Mounted in app.js at /api/password (req 2).
// Public on purpose: the person asking for a reset cannot log in.
router.post('/request-otp', controller.requestOtp); // { email }  -> emails a one-time password (name used by the frontend)
router.post('/forgot', controller.requestOtp); // same thing, alternative name
router.post('/reset', controller.resetPassword); // { email, otp, newPassword }
router.post('/verify-otp', controller.verifyOtp);
router.post('/reset-password', controller.resetPassword);
module.exports = router;