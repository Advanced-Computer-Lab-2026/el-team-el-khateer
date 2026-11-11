// Owner: M2 - requirement 83. Every extra-hours rule lives here, as pure functions (no database).
// The controller loads the data and asks these functions; the coordinator review (84-87) and the
// student pages reuse the same functions, so a rule is only ever written once.
//
// The credit-hour allowance itself comes from M4's services/creditHours.js - never re-implemented here.
const { getAllowance, getStandardAllowance } = require('./creditHours');

const MAX_TOTAL_HOURS = 34; // allowed + extra hours may never go above this
const NOT_GRADUATING_MAX_EXTRA = 3; // a student not graduating within a year gets at most +3
const PRICE_PER_HOUR = { repeated: 1000, new: 800 }; // EGP per credit hour
const CURRENCY = 'EGP';

// Requests whose hours still count against the student's limit for the term.
// (A rejected, withdrawn or cancelled request, or a refunded one, frees its hours again.)
function countsTowardLimit(request) {
  if (!['pending', 'approved'].includes(request.status)) return false;
  return !['refunded', 'cancelled'].includes(request.settlementStatus);
}

// "Graduating within a year" = the hours left in the major fit in this semester plus the next one,
// using the standard allowance of each. remainingHours = courses of the major not passed and not current.
function isGraduatingWithinYear(student, remainingHours) {
  const semester = student.currentSemester;
  const twoSemesters = getStandardAllowance(semester) + getStandardAllowance(semester + 1);
  return remainingHours <= twoSemesters;
}

// The most extra hours this student can get this term (before subtracting earlier requests).
//   - probation: none
//   - never above MAX_TOTAL_HOURS in total
//   - not graduating within a year: at most NOT_GRADUATING_MAX_EXTRA
function getExtraHoursLimit(student, remainingHours) {
  const allowance = getAllowance(student);
  const graduatingWithinYear = isGraduatingWithinYear(student, remainingHours);
  const room = Math.max(0, MAX_TOTAL_HOURS - allowance.allowed);

  let maxExtra = 0;
  if (allowance.canReceiveIncrease) {
    maxExtra = graduatingWithinYear ? room : Math.min(NOT_GRADUATING_MAX_EXTRA, room);
  }

  return {
    standard: allowance.standard,
    allowed: allowance.allowed,
    isProbation: allowance.isProbation,
    canReceiveIncrease: allowance.canReceiveIncrease,
    maxTotal: MAX_TOTAL_HOURS,
    maxExtra,
    graduatingWithinYear,
    remainingHours,
  };
}

// Price of the requested hours of one course: EGP 1,000 per hour if the student attempted the
// course before (repeated), EGP 800 per hour otherwise (new).
function priceCourse({ hours, repeated }) {
  const pricePerHour = repeated ? PRICE_PER_HOUR.repeated : PRICE_PER_HOUR.new;
  return { pricePerHour, amount: pricePerHour * hours };
}

// The hours an advisor may request for one course: a whole number from 1 to the course's credit hours.
function checkCourseHours(hours, creditHours) {
  return Number.isInteger(hours) && hours >= 1 && hours <= creditHours;
}

// Totals for the requested courses: [{ hours, repeated, ... }]
function priceRequest(courses) {
  const priced = courses.map((c) => ({ ...c, ...priceCourse(c) }));
  return {
    courses: priced,
    hours: priced.reduce((sum, c) => sum + c.hours, 0),
    amount: priced.reduce((sum, c) => sum + c.amount, 0),
    currency: CURRENCY,
  };
}

// Checks a new request. Returns a list of messages; an empty list means the request is allowed.
//   limit            - result of getExtraHoursLimit
//   alreadyRequested - extra hours of this term's earlier requests that still count (countsTowardLimit)
//   hours            - extra hours of the new request
function checkRequest({ limit, alreadyRequested = 0, hours }) {
  const errors = [];

  if (limit.isProbation) {
    errors.push('Students on probation cannot receive extra hours.');
    return errors;
  }
  if (limit.maxExtra === 0) {
    errors.push(
      `This student's allowance is already ${limit.allowed} hours, so no extra hours are possible (maximum ${limit.maxTotal} in total).`
    );
    return errors;
  }

  const left = Math.max(0, limit.maxExtra - alreadyRequested);
  if (!Number.isFinite(hours) || hours < 1) {
    errors.push('Select at least one course.');
  } else if (hours > left) {
    const why = limit.graduatingWithinYear
      ? `the total may not exceed ${limit.maxTotal} hours`
      : `students who are not graduating within a year can get at most +${NOT_GRADUATING_MAX_EXTRA} hours`;
    const earlier = alreadyRequested ? ` (${alreadyRequested} already requested this term)` : '';
    errors.push(`${hours} extra hours requested, but only ${left} more are possible${earlier}: ${why}.`);
  }
  return errors;
}

// Req 87: before approval, the itemized cost must still match the prices and add up to the total.
// Returns a list of messages; an empty list means the cost is confirmed.
function confirmCost(request) {
  const errors = [];
  // Plain copies, so this works for Mongoose documents as well as plain objects.
  const courses = request.courses.map((c) => ({
    code: c.code,
    creditHours: c.creditHours,
    hours: c.hours,
    repeated: c.repeated,
    pricePerHour: c.pricePerHour,
    amount: c.amount,
  }));
  for (const c of courses) {
    if (!checkCourseHours(c.hours, c.creditHours)) {
      errors.push(`${c.code}: ${c.hours} requested hours is not between 1 and ${c.creditHours}.`);
    }
    const expected = priceCourse(c);
    if (c.pricePerHour !== expected.pricePerHour || c.amount !== expected.amount) {
      errors.push(`${c.code}: cost ${c.amount} does not match ${c.hours} x ${expected.pricePerHour} = ${expected.amount}.`);
    }
  }
  const totals = priceRequest(courses);
  if (request.hours !== totals.hours) errors.push(`Total hours ${request.hours} do not match the courses (${totals.hours}).`);
  if (request.amount !== totals.amount) errors.push(`Total cost ${request.amount} does not match the courses (${totals.amount}).`);
  return errors;
}

// Req 84: the eligibility checks of a saved request, as the coordinator sees them.
// Uses the allowance snapshot taken when the request was submitted.
// Returns [{ rule, passed, detail }]; passed is null when the check does not apply.
function describeEligibility(request) {
  const a = request.allowance || {};
  const hours = request.hours;
  const total = a.allowed + hours;
  const earlier = a.alreadyRequested || 0;

  const checks = [
    {
      rule: 'Not on academic probation',
      passed: a.isProbation !== true,
      detail: a.isProbation ? 'The student was on probation' : `Allowance ${a.allowed} hours, not reduced for probation`,
    },
    {
      rule: `Total hours do not exceed ${a.maxTotal}`,
      passed: total + earlier <= a.maxTotal,
      detail: `${a.allowed} allowed + ${earlier ? `${earlier} earlier extra + ` : ''}${hours} requested = ${total + earlier} of ${a.maxTotal}`,
    },
    {
      rule: 'Graduating within one year',
      passed: null,
      detail: a.graduatingWithinYear
        ? `Yes (${a.remainingHours} hours left in the major): may add hours up to the ${a.maxTotal}-hour maximum`
        : `No (${a.remainingHours} hours left in the major): may add at most ${NOT_GRADUATING_MAX_EXTRA} hours above the standard allowance`,
    },
  ];

  if (!a.graduatingWithinYear) {
    checks.push({
      rule: `At most ${NOT_GRADUATING_MAX_EXTRA} hours above the standard allowance`,
      passed: earlier + hours <= NOT_GRADUATING_MAX_EXTRA,
      detail: `${earlier + hours} extra hours above the standard allowance of ${a.standard}`,
    });
  }

  checks.push({
    rule: 'Within the extra hours still possible when submitted',
    passed: hours <= Math.max(0, a.maxExtra - earlier),
    detail: `${hours} requested, ${Math.max(0, a.maxExtra - earlier)} possible (maximum ${a.maxExtra} this term${earlier ? `, ${earlier} already requested` : ''})`,
  });

  return checks;
}

module.exports = {
  confirmCost,
  describeEligibility,
  MAX_TOTAL_HOURS,
  NOT_GRADUATING_MAX_EXTRA,
  PRICE_PER_HOUR,
  CURRENCY,
  countsTowardLimit,
  isGraduatingWithinYear,
  getExtraHoursLimit,
  priceCourse,
  checkCourseHours,
  priceRequest,
  checkRequest,
};
