// Owner: M2. Everyone who needs to send an email imports sendEmail from here.
// M2: replace the console.log with nodemailer (or similar) when building req 2.
async function sendEmail({ to, subject, text }) {
  console.log(`[EMAIL STUB] to=${to} subject="${subject}"\n${text}`);
}

module.exports = { sendEmail };
