// Owner: M6 - requirements 16, 17. Shared lookups for academic terms.
//
//   const { getCurrentTerm } = require('../services/termService');
//   const term = await getCurrentTerm();   // null when no term has been created
const Term = require('../models/Term');

// The term that is running today. Between two terms (e.g. the break before Spring) it is
// the next term to start, because that is the one students are being scheduled for.
async function getCurrentTerm(now = new Date()) {
  const running = await Term.findOne({ termStart: { $lte: now }, termEnd: { $gte: now } }).sort({ termStart: -1 });
  if (running) return running;
  return Term.findOne({ termStart: { $gt: now } }).sort({ termStart: 1 });
}

module.exports = { getCurrentTerm };
