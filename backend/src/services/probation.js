// Req 118 - how many semesters in a row an advising student has been on probation.
//
// Worked out from the academic history every time (nothing has to maintain a counter):
//   - the student's CURRENT standing is the stored one (User.gpa / academicStanding, creditHours.isProbation);
//   - each EARLIER Winter / Spring semester is on probation when the cumulative GPA after it was 3.70 or
//     above (GUC scale, F = 5.0). A repeated course counts with its latest attempt only.
// The count is the current semester (1 when on probation) plus the unbroken run of earlier probation semesters.
// A student with no graded history falls back to the stored User.consecutiveProbationSemesters.
const AcademicRecord = require('../models/AcademicRecord');
require('../models/Course'); // registered so populate() works wherever this service is used
require('../models/Term');
const { isProbation, PROBATION_GPA } = require('./creditHours');
const { getFinalGrade } = require('./remainingCourses');

const GRADE_POINTS = {
  'A+': 0.7, A: 1.0, 'A-': 1.3, 'B+': 1.7, B: 2.0, 'B-': 2.3, 'C+': 2.7, C: 3.0, 'C-': 3.3, 'D+': 3.7, D: 4.0, F: 5.0,
};
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };

function gradePoints(grade) {
  if (!grade) return null;
  const value = String(grade).trim().toUpperCase();
  if (value.startsWith('F')) return 5.0;
  if (Object.prototype.hasOwnProperty.call(GRADE_POINTS, value)) return GRADE_POINTS[value];
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null; // 'IP', 'W', ... carry no points
}

// Chronological position of a term: Winter 2025-2026 < Spring 2025-2026 < Summer 2025-2026 < Winter 2026-2027.
const termOrder = (term) => Number(String(term.academicYear).slice(0, 4)) * 3 + (SEASON_ORDER[term.season] ?? 0);

// Cumulative GPA of the graded records up to (and including) a term order; each course counts once, latest attempt.
function cumulativeGpa(graded, upTo) {
  const latest = new Map();
  for (const r of graded.filter((g) => g.order <= upTo).sort((a, b) => a.order - b.order)) {
    latest.set(r.courseId, r); // later attempts overwrite earlier ones
  }
  let weighted = 0;
  let hours = 0;
  for (const r of latest.values()) {
    weighted += r.points * r.creditHours;
    hours += r.creditHours;
  }
  return hours > 0 ? weighted / hours : null;
}

/**
 * records: the student's AcademicRecords with course (creditHours) and term (season, academicYear) populated.
 * Returns { count, source: 'history' | 'stored' }.
 */
function countConsecutiveProbation(student, records) {
  const graded = (records || [])
    .filter((r) => r.status === 'completed' && r.course && r.term)
    .map((r) => ({
      courseId: String(r.course._id || r.course),
      creditHours: r.course.creditHours || 0,
      points: gradePoints(getFinalGrade(r)),
      order: termOrder(r.term),
      season: r.term.season,
    }))
    .filter((r) => r.points !== null && r.creditHours > 0);

  if (graded.length === 0) {
    const stored = isProbation(student) ? Math.max(1, student.consecutiveProbationSemesters || 0) : 0;
    return { count: stored, source: 'stored' };
  }
  if (!isProbation(student)) return { count: 0, source: 'history' };

  // The semesters that already finished, newest first. The newest one IS the stored current standing,
  // so only the ones before it are worked out from grades.
  const semesterOrders = [...new Set(graded.filter((r) => r.season !== 'Summer').map((r) => r.order))].sort((a, b) => b - a);
  let count = 1;
  for (const order of semesterOrders.slice(1)) {
    const gpa = cumulativeGpa(graded, order);
    if (gpa === null || gpa < PROBATION_GPA) break;
    count += 1;
  }
  return { count, source: 'history' };
}

async function loadRecords(student) {
  return AcademicRecord.find({ student: student._id })
    .populate('course', 'creditHours')
    .populate('term', 'season academicYear')
    .lean();
}

/** Computes the count for one student from the database. */
async function consecutiveProbationSemesters(student) {
  return countConsecutiveProbation(student, await loadRecords(student));
}

module.exports = { countConsecutiveProbation, consecutiveProbationSemesters, gradePoints };
