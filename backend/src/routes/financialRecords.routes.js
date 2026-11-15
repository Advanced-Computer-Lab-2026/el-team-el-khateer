const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listFinancialRecords } = require('../controllers/financialRecords.controller');

// Owner: M4 (98) + M8 (99, 100) + M6 (127 export)   |   Requirements: 98, 99, 100, 127
// Do NOT edit app.js - this file is already mounted.
router.get('/', protect, authorize('coordinator', 'administrator'), listFinancialRecords);

module.exports = router;