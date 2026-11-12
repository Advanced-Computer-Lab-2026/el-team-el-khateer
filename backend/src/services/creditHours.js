// Single source of truth for an advising student's credit-hour allowance (reqs 59, 73).
// Owner: M4. Other members (M2 extra hours, M5 draft courses, M10 mandatory courses) call this
// service; nobody re-implements these rules.

const PROBATION_GPA = 3.7; // GUC scale: 3.70 or above is probation

// Standard allowance by semester: 34 for 3-4, 30 for 5-6, 28 for 7, 24 from 8 onward.
// Semesters below 3 are not defined by the requirements; they get the 34-hour maximum.
function getStandardAllowance(semester) {
  if (!Number.isFinite(semester)) {
    throw new Error('currentSemester is required to calculate the credit-hour allowance');
  }
  if (semester >= 8) return 24;
  if (semester === 7) return 28;
  if (semester >= 5) return 30;
  return 34;
}

// GPA decides when it is stored; otherwise fall back to the stored academic standing.
function isProbation(student) {
  if (typeof student.gpa === 'number') return student.gpa >= PROBATION_GPA;
  return student.academicStanding === 'Probation';
}

// Probation students get 25% fewer hours, rounded up, and cannot receive an increase.
function getAllowance(student) {
  const standard = getStandardAllowance(student.currentSemester);
  const probation = isProbation(student);
  const allowed = probation ? Math.ceil((standard * 3) / 4) : standard;
  return { standard, allowed, isProbation: probation, canReceiveIncrease: !probation };
}

// selected = hours of the courses on the draft; extra = extra hours that have been activated.
function getHoursSummary(student, { selectedHours = 0, extraHours = 0 } = {}) {
  const { allowed } = getAllowance(student);
  const total = allowed + extraHours;
  return {
    allowed,
    extra: extraHours,
    selected: selectedHours,
    remaining: Math.max(0, total - selectedHours),
    overBy: Math.max(0, selectedHours - total),
  };
}

module.exports = { PROBATION_GPA, getStandardAllowance, isProbation, getAllowance, getHoursSummary };