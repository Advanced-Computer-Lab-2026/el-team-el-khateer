const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorizeStudentType } = require('../middleware/roles');
const { getMyWallet } = require('../controllers/walletController');

// Owner: M8   |   Requirements: 89
// GET /api/wallet - balance + transaction history (advising students only)
router.get('/', protect, authorizeStudentType('advising'), getMyWallet);

module.exports = router;
