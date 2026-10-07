// Owner: M1 - requirements 1 (login) and 3 (logout).
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

const STUDENT_DOMAIN = '@student.guc.edu.eg';
const STAFF_DOMAIN = '@guc.edu.eg';

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });
}

// POST /api/auth/login   body: { email, password }   ->   { token, user }
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) throw new HttpError(400, 'Email and password are required');

    const normalized = String(email).trim().toLowerCase();
    if (!normalized.endsWith(STUDENT_DOMAIN) && !normalized.endsWith(STAFF_DOMAIN)) {
      throw new HttpError(400, 'Please use your GUC email');
    }

    // passwordHash is hidden by default (select: false), so ask for it explicitly.
    const user = await User.findOne({ email: normalized }).select('+passwordHash');

    // Same message for "no such user" and "wrong password" so emails can't be probed.
    const passwordOk = user && (await bcrypt.compare(password, user.passwordHash));
    if (!passwordOk) throw new HttpError(401, 'Invalid email or password');

    // Checked AFTER the password so strangers can't learn which accounts are deactivated.
    if (!user.isActive) {
      throw new HttpError(403, 'This account is deactivated. Contact the administrator.');
    }

    res.json({ token: signToken(user), user }); // toJSON strips passwordHash
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/logout   (requires token)
// JWTs are stateless, so the server has nothing to destroy: the client deletes its token.
exports.logout = (req, res) => {
  res.json({ message: 'Logged out successfully' });
};