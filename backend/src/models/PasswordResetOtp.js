const mongoose = require('mongoose');

// Owner: M2 - requirement 2. One active reset code per user, kept in its own collection
// so models/User.js does not change. The code itself is never stored, only its bcrypt hash.
const passwordResetOtpSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  otpHash: { type: String, required: true },
  attempts: { type: Number, default: 0 }, // wrong guesses so far
  sentAt: { type: Date, default: Date.now }, // used for the "once per minute" limit
  expiresAt: { type: Date, required: true },
});

// MongoDB deletes the document by itself once expiresAt has passed.
passwordResetOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PasswordResetOtp', passwordResetOtpSchema);