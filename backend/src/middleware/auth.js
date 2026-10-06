const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('./errorHandler');

// Protects a route: requires "Authorization: Bearer <token>".
// Rejects inactive accounts. Sets req.user (without passwordHash).
async function protect(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Not logged in');

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw new HttpError(401, 'Invalid or expired token');
    }

    const user = await User.findById(payload.id);
    if (!user) throw new HttpError(401, 'Account no longer exists');
    if (!user.isActive) throw new HttpError(403, 'This account is deactivated');

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { protect };
