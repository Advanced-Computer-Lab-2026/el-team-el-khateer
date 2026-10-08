// Owner: M6 - requirements 16, 17: "Affected actions are blocked after their applicable deadline."
// Put it on any route that must stop working once a term deadline has passed, AFTER protect:
//
//   const { requireBeforeDeadline } = require('../middleware/deadline');
//   router.put('/me', protect, requireBeforeDeadline('advisingDeadline'), saveMyPreferences);
//   router.post('/', protect, requireBeforeDeadline('swapDeadline'), createSwapRequest);
//
// The term is taken from the request (body.term, params.termId or query.term) and falls back
// to the current term. When the request is allowed, the term is available as req.term.
const Term = require('../models/Term');
const { HttpError } = require('./errorHandler');
const { getCurrentTerm } = require('../services/termService');
const { isDeadlinePassed } = require('../services/termDeadlines');

const DEADLINES = {
  advisingDeadline: { kind: 'advising', label: 'advising deadline' },
  swapDeadline: { kind: 'swap', label: 'schedule-swap deadline' },
};

function requireBeforeDeadline(field) {
  const deadline = DEADLINES[field];
  // Fails when the route file loads, so a typo is caught on startup and not on the first request.
  if (!deadline) throw new Error(`Unknown deadline: ${field}. Use 'advisingDeadline' or 'swapDeadline'.`);

  return async (req, res, next) => {
    try {
      const termId = (req.body && req.body.term) || req.params.termId || req.query.term;
      const term = termId ? await Term.findById(termId) : await getCurrentTerm();
      if (!term) {
        throw new HttpError(404, termId ? 'Academic term not found' : 'There is no current academic term');
      }
      if (isDeadlinePassed(term, deadline.kind)) {
        throw new HttpError(403, `The ${deadline.label} for ${term.season} ${term.academicYear} has passed`);
      }
      req.term = term;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireBeforeDeadline };
