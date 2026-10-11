// Owner: M10 - Requirement 55 - Transcript
const { buildTranscript } = require('../services/transcript');

// GET /api/transcript/:studentId?academicYear=2025-2026
// academicYear is optional: without it the latest attended year is returned.
// The response always lists attendedYears for the year selector.
async function getTranscript(req, res, next) {
  try {
    // Student lookup and access rules are handled by middleware/historyAccess.js
    res.json(await buildTranscript(req.student, req.query.academicYear));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTranscript,
};
