// Owner: M6 - requirements 16, 17: "Affected actions are blocked after their applicable deadline."
// Any feature that must respect a term deadline calls this from its own controller:
//
//   const { assertBeforeDeadline } = require('../services/termDeadlines');
//   await assertBeforeDeadline(termId, 'advising');   // advising-student actions
//   await assertBeforeDeadline(termId, 'swap');       // normal-student whole-schedule swaps
//
// It throws an HttpError (404 / 403) that errorHandler turns into the response.
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');

const DEADLINES = {
  advising: { field: 'advisingDeadline', label: 'advising deadline' },
  swap: { field: 'swapDeadline', label: 'schedule-swap deadline' },
};

// term: a Term document (or plain object with the deadline fields).
function isDeadlinePassed(term, kind, now = new Date()) {
  const deadline = DEADLINES[kind];
  if (!deadline) throw new Error(`Unknown deadline kind: ${kind}`);
  return now > new Date(term[deadline.field]);
}

// Loads the term and throws if the deadline has passed. Returns the term so callers can reuse it.
async function assertBeforeDeadline(termId, kind) {
  const term = await Term.findById(termId);
  if (!term) throw new HttpError(404, 'Academic term not found');
  if (isDeadlinePassed(term, kind)) {
    throw new HttpError(403, `The ${DEADLINES[kind].label} for ${term.season} ${term.academicYear} has passed`);
  }
  return term;
}

module.exports = { isDeadlinePassed, assertBeforeDeadline };
