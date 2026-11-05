// Owner: M3 (Jolie) | Requirements 11, 12: Coordinator adds/removes advisors using their GUC email
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { notify } = require('../services/notificationService'); // Req 13 (M2): advisor email

const STAFF_DOMAIN = '@guc.edu.eg';

// Advisors count as "in the advising system" unless they were explicitly removed
const IN_SYSTEM = { isInAdvisingSystem: { $ne: false } };

// Cleans the email typed by the Coordinator and checks it is a GUC staff email
function normalizeAdvisorEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) throw new HttpError(400, "Please enter the advisor's GUC email");
  if (!email.endsWith(STAFF_DOMAIN)) {
    throw new HttpError(400, `Advisor emails must end with ${STAFF_DOMAIN}`);
  }
  return email;
}

// Finds the advisor account for a (cleaned) email, or throws 404
async function findAdvisorByEmail(email) {
  const advisor = await User.findOne({ email, role: 'advisor' });
  if (!advisor) throw new HttpError(404, 'No advisor account found with this email');
  return advisor;
}

// Only the fields the frontend needs about an advisor
function advisorSummary(advisor) {
  return {
    fullName: advisor.fullName,
    email: advisor.email,
    isInAdvisingSystem: advisor.isInAdvisingSystem !== false,
  };
}

// GET /api/advisors           (Coordinator) advisors currently in the advising system
// GET /api/advisors?all=true  (Coordinator) every advisor account, including removed ones
async function listAdvisors(req, res, next) {
  try {
    const includeRemoved = req.query.all === 'true';
    const filter = includeRemoved ? { role: 'advisor' } : { role: 'advisor', ...IN_SYSTEM };

    const advisors = await User.find(filter).sort({ fullName: 1 });
    res.json(advisors.map(advisorSummary));
  } catch (err) {
    next(err);
  }
}

// GET /api/advisors/lookup?email=...  (Coordinator, Req 11)
// When a valid advisor email is entered, return the advisor's full name.
async function lookupAdvisor(req, res, next) {
  try {
    const email = normalizeAdvisorEmail(req.query.email);
    const advisor = await findAdvisorByEmail(email);
    res.json(advisorSummary(advisor));
  } catch (err) {
    next(err);
  }
}

// POST /api/advisors  body: { email }  (Coordinator, Req 11)
// Adds an advisor to the advising system.
async function addAdvisor(req, res, next) {
  try {
    const email = normalizeAdvisorEmail(req.body.email);
    const advisor = await findAdvisorByEmail(email);

    if (advisor.isInAdvisingSystem !== false) {
      throw new HttpError(409, `${advisor.fullName} is already in the advising system`);
    }

    advisor.isInAdvisingSystem = true;
    await advisor.save();
    // Req 13 (M2): emails the advisor "you were added". Not awaited, so the Coordinator's
    // button answers at once; notify() never throws and logs its own errors.
    notify(advisor._id, 'ADVISOR_ADDED');

    res.json({
      message: `${advisor.fullName} was added to the advising system`,
      advisor: advisorSummary(advisor),
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/advisors/:email  (Coordinator, Req 12)
// Removes an advisor from the advising system WITHOUT deleting the account,
// so their previous actions stay in the schedule activity history.
async function removeAdvisor(req, res, next) {
  try {
    const email = normalizeAdvisorEmail(req.params.email);
    const advisor = await findAdvisorByEmail(email);

    if (advisor.isInAdvisingSystem === false) {
      throw new HttpError(409, `${advisor.fullName} is not in the advising system`);
    }

    advisor.isInAdvisingSystem = false; // no delete: the user and their history stay
    await advisor.save();
    // Req 13 (M2): emails the advisor "you were removed" (same notes as above)
    notify(advisor._id, 'ADVISOR_REMOVED');

    // Not blocking: just tell the Coordinator if students still need reassigning (Req 14)
    const assigned = await User.countDocuments({ role: 'student', advisor: advisor._id });
    const note =
      assigned > 0
        ? ` Note: ${assigned} student(s) are still assigned to this advisor and should be reassigned.`
        : '';

    res.json({
      message: `${advisor.fullName} was removed from the advising system.${note}`,
      advisor: advisorSummary(advisor),
      studentsStillAssigned: assigned,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAdvisors, lookupAdvisor, addAdvisor, removeAdvisor };