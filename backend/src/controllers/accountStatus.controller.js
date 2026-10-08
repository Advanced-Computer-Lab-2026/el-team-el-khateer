// Owner: M1 - requirement 10 (activate / deactivate a user account).
// Deactivation only flips isActive. Nothing is deleted, so academic,
// scheduling and audit history stay intact.
//
// Login (auth.controller) and the protect middleware reject inactive
// accounts, so existing tokens stop working too.

const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// GET /api/auth/users
// Administrator only
// Returns all users so the administrator can activate/deactivate accounts.
exports.listUsers = async (req, res, next) => {
  try {
    const users = await User.find({})
      .select('_id fullName email role isActive')
      .sort({ fullName: 1 });

    res.json(users);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/auth/users/:id/status
// body: { isActive: true | false }
// Administrator only
exports.setUserStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
      throw new HttpError(400, 'isActive must be true or false');
    }

    // Prevent an administrator from deactivating their own account.
    if (String(req.user._id) === id && isActive === false) {
      throw new HttpError(400, 'You cannot deactivate your own account');
    }

    const user = await User.findByIdAndUpdate(
      id,
      { isActive },
      { new: true }
    );

    if (!user) {
      throw new HttpError(404, 'User not found');
    }

    res.json({
      message: `Account ${isActive ? 'activated' : 'deactivated'}`,
      user,
    });
  } catch (err) {
    next(err);
  }
};