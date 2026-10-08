const nodemailer = require('nodemailer');

// Owner: M2. Everyone who needs to send an email imports sendEmail from here.
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === 'true', // true for 465, false for 587
  auth: {
    user: process.env.SMTP_USER || process.env.EMAIL_USER,
    pass: process.env.SMTP_PASS || process.env.EMAIL_PASS,
  },
});

async function sendEmail({ to, subject, text, html }) {
  // Development fallback stub if SMTP credentials are not configured in .env
  if (!process.env.SMTP_USER && !process.env.EMAIL_USER) {
    console.log(`[EMAIL STUB] to=${to} subject="${subject}"\n${text || html}`);
    return;
  }

  const mailOptions = {
    from: process.env.EMAIL_FROM || `"GUC Advising System" <${process.env.SMTP_USER || process.env.EMAIL_USER}>`,
    to,
    subject,
    text,
    html: html || text,
  };

  return await transporter.sendMail(mailOptions);
}

module.exports = { sendEmail };