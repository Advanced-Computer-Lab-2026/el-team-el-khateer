const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Otp = require('../models/Otp');
const { sendEmail } = require('../services/emailService');
const { HttpError } = require('../middleware/errorHandler');

const STUDENT_DOMAIN = '@student.guc.edu.eg';
const STAFF_DOMAIN = '@guc.edu.eg';

// POST /api/password/request-otp
exports.requestOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) throw new HttpError(400, 'Email is required');

    const normalized = String(email).trim().toLowerCase();
    if (!normalized.endsWith(STUDENT_DOMAIN) && !normalized.endsWith(STAFF_DOMAIN)) {
      throw new HttpError(400, 'Please enter a valid GUC email address');
    }

    const user = await User.findOne({ email: normalized });
    if (!user) {
      throw new HttpError(404, 'No account found with this email');
    }

    // Req 1.0 & 2.0: Only active accounts can request a password reset
    if (!user.isActive) {
      throw new HttpError(403, 'This account is deactivated. Contact the administrator.');
    }

    // Generate 6-digit random numeric OTP
    const otpCode = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otpCode, 10);

    // Delete any previous active OTPs for this user
    await Otp.deleteMany({ email: normalized });

    // Store new OTP
    await Otp.create({
      email: normalized,
      otpHash,
    });

    // Send email via emailService
    await sendEmail({
      to: normalized,
      subject: 'Password Reset OTP - GUC Advising System',
      text: `Your password reset OTP is ${otpCode}. It expires in 10 minutes.`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
          <h2>GUC Advising System</h2>
          <p>Hello ${user.fullName},</p>
          <p>You requested a password reset. Use the following One-Time Password (OTP) to proceed:</p>
          <h1 style="color: #004085; letter-spacing: 4px; background: #f0f4f8; padding: 10px 20px; display: inline-block; border-radius: 6px;">${otpCode}</h1>
          <p>This code is valid for <strong>10 minutes</strong>. Do not share this code with anyone.</p>
          <p>If you did not request a password reset, please ignore this email.</p>
        </div>
      `,
    });

    res.json({ message: 'OTP sent successfully to your GUC email' });
  } catch (err) {
    next(err);
  }
};

// POST /api/password/verify-otp
exports.verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) throw new HttpError(400, 'Email and OTP code are required');

    const normalized = String(email).trim().toLowerCase();
    const otpRecord = await Otp.findOne({ email: normalized });
    if (!otpRecord) {
      throw new HttpError(400, 'Invalid or expired OTP');
    }

    const isMatch = await bcrypt.compare(String(otp), otpRecord.otpHash);
    if (!isMatch) {
      throw new HttpError(400, 'Invalid or expired OTP');
    }

    res.json({ message: 'OTP verified successfully' });
  } catch (err) {
    next(err);
  }
};

// POST /api/password/reset-password
exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      throw new HttpError(400, 'Email, OTP, and new password are required');
    }

    if (String(newPassword).length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters long');
    }

    const normalized = String(email).trim().toLowerCase();
    const otpRecord = await Otp.findOne({ email: normalized });
    if (!otpRecord) {
      throw new HttpError(400, 'OTP session expired. Please request a new code');
    }

    const isMatch = await bcrypt.compare(String(otp), otpRecord.otpHash);
    if (!isMatch) {
      throw new HttpError(400, 'Invalid OTP');
    }

    const user = await User.findOne({ email: normalized });
    if (!user) {
      throw new HttpError(404, 'User not found');
    }

    if (!user.isActive) {
      throw new HttpError(403, 'This account is deactivated');
    }

    // Update passwordHash (matching User.js schema field)
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    await user.save();

    // Invalidate the used OTP
    await Otp.deleteMany({ email: normalized });

    res.json({ message: 'Password has been reset successfully' });
  } catch (err) {
    next(err);
  }
};