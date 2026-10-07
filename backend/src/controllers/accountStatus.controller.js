// Owner: M1 - requirement 10 (activate / deactivate a user account).
// Deactivation only flips isActive. Nothing is deleted, so academic, scheduling
// and audit history stay intact. Login (auth.controller) and the protect
// middleware both reject inactive accounts, so existing tokens stop working too.
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// PATCH /api/auth/users/:id/status   body: { isActive: true | false }   (administrator only)
exports.setUserStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
      throw new HttpError(400, 'isActive must be true or false');
    }
    if (String(req.user._id) === id && isActive === false) {
      throw new HttpError(400, 'You cannot deactivate your own account');
    }

    // An invalid id format is turned into a 400 by errorHandler (CastError).
    const user = await User.findByIdAndUpdate(id, { isActive }, { new: true });
    if (!user) throw new HttpError(404, 'User not found');

    res.json({
      message: `Account ${isActive ? 'activated' : 'deactivated'}`,
      user,
    });
  } catch (err) {
    next(err);
  }
};