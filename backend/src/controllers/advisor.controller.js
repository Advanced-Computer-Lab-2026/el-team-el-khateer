// Owner: M3 (Jolie) | Requirements 11, 12: Coordinator adds/removes advisors using their GUC email
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

const STAFF_DOMAIN = '@guc.edu.eg';

// Cleans the email typed by the Coordinator and checks it is a GUC staff email
function normalizeAdvisorEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) throw new HttpError(400, "Please enter the advisor's GUC email");
  if (!email.endsWith(STAFF_DOMAIN)) {
    throw new HttpError(400, `Advisor emails must end with ${STAFF_DOMAIN}`);
  }
  return email;
}

// GET /api/advisors/lookup?email=...  (Coordinator only, Req 11)
// When a valid advisor email is entered, return the advisor's full name.
async function lookupAdvisor(req, res, next) {
  try {
    const email = normalizeAdvisorEmail(req.query.email);
    const advisor = await User.findOne({ email, role: 'advisor' });
    if (!advisor) throw new HttpError(404, 'No advisor account found with this email');

    res.json({ fullName: advisor.fullName, email: advisor.email });
  } catch (err) {
    next(err);
  }
}

module.exports = { lookupAdvisor };