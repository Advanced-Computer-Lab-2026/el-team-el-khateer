// Run with: node src/seed/seedTerms.js   (from /backend). M6 owns this file.
// Loads the academic terms the other features need: three finished terms (sources for
// duplicating offerings, and for testing actions that are blocked after a deadline),
// the current term and the next one.
// Safe to re-run: terms are matched by academic year + season and updated in place
// (never wiped), so the _ids that offerings and schedules point at stay the same.
require('dotenv').config();
const mongoose = require('mongoose');
const Term = require('../models/Term');

// Dates are in the server's local time. Start dates begin at 00:00 and end dates run to the
// end of that day, the same way the Academic terms page saves them.
const startOf = (day) => new Date(`${day}T00:00:00`);
const endOf = (day) => new Date(`${day}T23:59:59`);

// [academic year, season, term start, term end, teaching start, teaching end, advising deadline, swap deadline]
// The current term's deadlines are kept open until after the Sprint 2 and 3 evaluations so
// advising and whole-schedule-swap actions can be demonstrated.
const terms = [
  // ---- Finished terms: every deadline has passed ----
  ['2025-2026', 'Winter', '2025-09-13', '2026-01-29', '2025-09-20', '2026-01-08', '2025-10-04', '2025-09-27'],
  ['2025-2026', 'Spring', '2026-02-07', '2026-06-18', '2026-02-14', '2026-05-28', '2026-02-28', '2026-02-21'],
  ['2025-2026', 'Summer', '2026-07-04', '2026-08-27', '2026-07-11', '2026-08-20', '2026-07-18', '2026-07-15'],

  // ---- Current term ----
  ['2026-2027', 'Winter', '2026-09-12', '2027-01-28', '2026-09-19', '2027-01-07', '2026-12-31', '2026-12-15'],

  // ---- Next term ----
  ['2026-2027', 'Spring', '2027-02-06', '2027-06-17', '2027-02-13', '2027-05-27', '2027-02-27', '2027-02-20'],
];

async function seedTerms() {
  await mongoose.connect(process.env.MONGO_URI);

  for (const [academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advising, swap] of terms) {
    const term = (await Term.findOne({ academicYear, season })) || new Term({ academicYear, season });
    term.set({
      termStart: startOf(termStart),
      termEnd: endOf(termEnd),
      teachingStart: startOf(teachingStart),
      teachingEnd: endOf(teachingEnd),
      advisingDeadline: endOf(advising),
      swapDeadline: endOf(swap),
    });
    await term.save();
    console.log(`${season} ${academicYear}: ${termStart} to ${termEnd}`);
  }

  console.log(`Seeded ${terms.length} academic terms.`);
  await mongoose.disconnect();
}

seedTerms().catch((err) => {
  console.error(err);
  process.exit(1);
});
