// Owner: M2 | Requirement 2: reset my password using a one-time password sent to my GUC email
// Works for every role (student, advisor, coordinator, administrator).
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const PasswordResetOtp = require('../models/PasswordResetOtp');
const emailService = require('../services/emailService');
const { HttpError } = require('../middleware/errorHandler');

const OTP_MINUTES = 10; // how long a code stays valid
const MAX_ATTEMPTS = 5; // wrong guesses before the code is thrown away
const RESEND_SECONDS = 60; // one new code per minute
const MIN_PASSWORD_LENGTH = 8; // change this to match the password rule M1 uses at registration

// Same answer whether or not the account exists, so nobody can use this form to find out who has an account.
const SENT_MESSAGE =
  'If an account exists for this email, a one-time password has been sent to it. You can request a new one after a minute.';

const normalizeEmail = (raw) => String(raw || '').trim().toLowerCase();
const invalidOtp = () => new HttpError(400, 'The one-time password is invalid or has expired');

// POST /api/password/forgot  body: { email }   (public: the user is logged out)
// Creates a 6-digit code, stores only its hash, and emails the code to the account.
async function requestOtp(req, res, next) {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) throw new HttpError(400, 'Please enter your GUC email');

    const user = await User.findOne({ email });
    if (!user || !user.isActive) return res.json({ message: SENT_MESSAGE });

    const existing = await PasswordResetOtp.findOne({ user: user._id });
    if (existing && Date.now() - existing.sentAt.getTime() < RESEND_SECONDS * 1000) {
      return res.json({ message: SENT_MESSAGE }); // asked again too soon: keep the code already sent
    }

    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await PasswordResetOtp.findOneAndUpdate(
      { user: user._id },
      {
        otpHash: await bcrypt.hash(otp, 10),
        attempts: 0,
        sentAt: new Date(),
        expiresAt: new Date(Date.now() + OTP_MINUTES * 60 * 1000),
      },
      { upsert: true, setDefaultsOnInsert: true }
    );

    try {
      await emailService.sendEmail({
        to: user.email,
        subject: 'Your password reset code',
        text:
          `Hello ${user.fullName},\n\n` +
          `Your one-time password is: ${otp}\n\n` +
          `It expires in ${OTP_MINUTES} minutes. If you did not ask to reset your password, ignore this email.`,
      });
    } catch (err) {
      console.error('[password] could not send the reset email:', err.message);
      await PasswordResetOtp.deleteOne({ user: user._id });
      throw new HttpError(503, 'We could not send the email right now. Please try again in a few minutes.');
    }

    res.json({ message: SENT_MESSAGE });
  } catch (err) {
    next(err);
  }
}

// POST /api/password/reset  body: { email, otp, newPassword }   (public)
// Checks the code, then sets the new password. A code works once.
async function resetPassword(req, res, next) {
  try {
    const email = normalizeEmail(req.body.email);
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!email || !otp || !newPassword) {
      throw new HttpError(400, 'Email, one-time password and new password are required');
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new HttpError(400, `The new password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }

    const user = await User.findOne({ email });
    const record = user && (await PasswordResetOtp.findOne({ user: user._id }));
    if (!user || !user.isActive || !record) throw invalidOtp();

    if (record.expiresAt < new Date() || record.attempts >= MAX_ATTEMPTS) {
      await PasswordResetOtp.deleteOne({ _id: record._id });
      throw invalidOtp();
    }

    if (!(await bcrypt.compare(otp, record.otpHash))) {
      record.attempts += 1;
      await record.save();
      throw invalidOtp();
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    await user.save();
    await PasswordResetOtp.deleteOne({ _id: record._id }); // one use only

    res.json({ message: 'Your password was reset. You can now log in with the new password.' });
  } catch (err) {
    next(err);
  }
}

// Updated verifyOtp using the PasswordResetOtp model consistency
// POST /api/password/verify  body: { email, otp }   (public)
// Checks the code validity and attempts before allowing the user to proceed to reset.
async function verifyOtp(req, res, next) {
  try {
    const email = normalizeEmail(req.body.email);
    const otp = String(req.body.otp || '').trim();

    if (!email || !otp) {
      throw new HttpError(400, 'Email and one-time password are required');
    }

    const user = await User.findOne({ email });
    const record = user && (await PasswordResetOtp.findOne({ user: user._id }));
    
    if (!user || !user.isActive || !record) {
      throw invalidOtp();
    }

    if (record.expiresAt < new Date() || record.attempts >= MAX_ATTEMPTS) {
      await PasswordResetOtp.deleteOne({ _id: record._id });
      throw invalidOtp();
    }

    if (!(await bcrypt.compare(otp, record.otpHash))) {
      record.attempts += 1;
      await record.save();
      throw invalidOtp();
    }

    res.json({
      success: true,
      message: 'OTP verified successfully. You can now reset your password.',
    });
  } catch (err) {
    next(err);
  }
}



module.exports = { requestOtp, resetPassword, verifyOtp };