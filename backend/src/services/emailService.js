// Owner: M2. Everyone who needs to send an email imports sendEmail from here.
//
//   const { sendEmail } = require('../services/emailService');
//   await sendEmail({ to: user.email, subject: 'Your OTP', text: `Your code is ${otp}` });
//
// Used by: advisor added / removed (req 13) through notificationService, and the password-reset OTP (req 2).
// The sender account lives in backend/.env (SMTP_*), never in the code. See INTEGRATION.md.
const nodemailer = require('nodemailer');

let transporter = null;
let warned = false;

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

// Dev redirect (see .env): the seeded users have made-up addresses, so emails can be sent to a real inbox instead.
//   MAIL_REDIRECT_STUDENT_TO  receives every email meant for a @student.guc.edu.eg address
//   MAIL_REDIRECT_STAFF_TO    receives every email meant for any other address (advisor, coordinator, admin)
//   MAIL_REDIRECT_TO          optional catch-all, used when the role-specific one is not set
// Returns null when nothing is set: the email then goes to the real recipient.
function redirectFor(to) {
  const isStudent = String(to).trim().toLowerCase().endsWith('@student.guc.edu.eg');
  const specific = isStudent ? process.env.MAIL_REDIRECT_STUDENT_TO : process.env.MAIL_REDIRECT_STAFF_TO;
  return specific || process.env.MAIL_REDIRECT_TO || null;
}

// Created on first use, so .env is already loaded by then.
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      // 465 = SSL from the start, 587 = STARTTLS. Can be forced with SMTP_SECURE=true/false.
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

// Sends one email. THROWS if sending fails, so a caller such as the OTP flow
// never tells the user "email sent" when it was not. (notificationService catches it.)
async function sendEmail({ to, subject, text, html }) {
  if (!to) throw new Error('sendEmail: "to" is required');

  // No SMTP settings in .env: fall back to printing, so teammates without credentials can still run the app.
  if (!isConfigured()) {
    if (!warned) {
      console.warn('[EMAIL] SMTP_HOST / SMTP_USER / SMTP_PASS are not set in .env: emails are only printed, NOT sent.');
      warned = true;
    }
    console.log(`[EMAIL STUB] to=${to} subject="${subject}"\n${text}`);
    return { stub: true };
  }

  // Dev helper: see redirectFor(). Remove the MAIL_REDIRECT_* lines from .env when the emails
  // must go to the actual recipients.
  const redirect = redirectFor(to);

  const info = await getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: redirect || to,
    subject: redirect ? `[to: ${to}] ${subject}` : subject,
    text: redirect ? `(Redirected. This email was meant for ${to}.)\n\n${text}` : text,
    html,
  });
  console.log(`[EMAIL SENT] to=${redirect || to} subject="${subject}" id=${info.messageId}`);
  return info;
}

// Checks the .env settings and login WITHOUT sending anything:
//   node -e "require('dotenv').config(); require('./src/services/emailService').verifyEmail().then(()=>console.log('SMTP OK'))"
async function verifyEmail() {
  if (!isConfigured()) throw new Error('SMTP_HOST / SMTP_USER / SMTP_PASS are not set in .env');
  await getTransporter().verify();
  return true;
}

module.exports = { sendEmail, verifyEmail };