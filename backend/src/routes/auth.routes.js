const express = require('express');

const router = express.Router();

const { protect } = require('../middleware/auth');

const { authorize } = require('../middleware/roles');

const { login, logout } = require('../controllers/auth.controller');

const { setUserStatus, listUsers } = require('../controllers/accountStatus.controller');

// Owner: M1 | Requirements: 1, 3, 10

router.post('/login', login);

router.post('/logout', protect, logout);

// Req 10: administrator views all user accounts
router.get(
  '/users',
  protect,
  authorize('administrator'),
  listUsers
);

// Req 10: administrator activates / deactivates any user account
router.patch(
  '/users/:id/status',
  protect,
  authorize('administrator'),
  setUserStatus
);

module.exports = router;