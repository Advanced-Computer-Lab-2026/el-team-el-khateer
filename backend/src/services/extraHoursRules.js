// Owner: M2 - requirement 83. Every extra-hours rule lives here, as pure functions (no database).
// The controller loads the data and asks these functions; the coordinator review (84-87) and the
// student pages reuse the same functions, so a rule is only ever written once.
//
// The credit-hour allowance itself comes from M4's services/creditHours.js - never re-implemented here.
const { getAllowance } = require('./creditHours');

const MAX_TOTAL_HOURS = 34; // Winter / Spring: allowed + extra hours may never go above this
const SUMMER_MAX_HOURS = 10; // Summer: the limit is the Summer allowance, so no extra hours fit
const NOT_GRADUATING_MAX_EXTRA = 3; // a student not graduating within a year gets at most +3
const PRICE_PER_HOUR = { repeated: 1000, new: 800 }; // EGP per credit hour
const CURRENCY = 'EGP';

// Graduating within one year = the missing courses fit in one Winter, one Spring and one Summer term.
const TERM_CAPACITY = { Winter: MAX_TOTAL_HOURS, Spring: MAX_TOTAL_HOURS, Summer: SUMMER_MAX_HOURS };
const REQUIRED_ELECTIVES = 4; // only 4 electives are needed to graduate (2 + 2, or split e.g. 3 + 1)

// Odd-semester courses run in the odd season (Winter), even-semester courses in the even season (Spring).
function seasonOfSemester(semester) {
  if (!Number.isFinite(semester)) return null;
  return semester % 2 === 1 ? 'Winter' : 'Spring';
}

// Can this course be taken in this season? (Odd courses in Winter, even courses in Spring.)
// Nothing is requested in Summer, because a Summer term cannot take extra hours.
function isOfferedInSeason(course, season) {
  if (season === 'Summer') return false;
  const courseSeason = seasonOfSemester(course.recommendedSemester);
  return courseSeason === null || courseSeason === season;
}

// Requests whose hours still count against the student's limit for the term.
// (A rejected, withdrawn or cancelled request, or a refunded one, frees its hours again.)
function countsTowardLimit(request) {
  if (!['pending', 'approved'].includes(request.status)) return false;
  return !['refunded', 'cancelled'].includes(request.settlementStatus);
}

// Is the student a graduation case: do the courses still missing fit in one Winter (34 h),
// one Spring (34 h) and one Summer (10 h)?
//   remaining     - the student's remaining courses [{ creditHours, recommendedSemester, type }]
//                   (M10's definition: not passed and not currently taken)
//   electivesDone - electives already passed or being taken now
// Only REQUIRED_ELECTIVES electives count. Odd courses go to Winter, even courses to Spring, and any
// course may go to Summer. Courses are never split between terms. The bachelor project has no credit
// hours, so it never counts.
function checkOneYear(remaining, { electivesDone = 0 } = {}) {
  const neededElectives = Math.max(0, REQUIRED_ELECTIVES - electivesDone);
  const required = remaining.filter((c) => c.type !== 'elective');
  const electives = remaining
    .filter((c) => c.type === 'elective')
    .sort((a, b) => a.creditHours - b.creditHours);
  const electiveSlots = Math.min(neededElectives, electives.length);

  const remainingHours =
    required.reduce((sum, c) => sum + c.creditHours, 0) +
    electives.slice(0, electiveSlots).reduce((sum, c) => sum + c.creditHours, 0);
  const capacity = TERM_CAPACITY.Winter + TERM_CAPACITY.Spring + TERM_CAPACITY.Summer;
  const result = { remainingHours, neededElectives, capacity: TERM_CAPACITY };

  if (electives.length < neededElectives || remainingHours > capacity) return { ...result, fits: false };

  // Try every way of placing the courses (they are few once the total fits in 78 hours).
  // A state is the hours used in Winter, Spring and Summer plus the electives chosen so far.
  const termsFor = (c) => {
    const season = seasonOfSemester(c.recommendedSemester);
    return season ? [season, 'Summer'] : ['Winter', 'Spring', 'Summer'];
  };
  const place = (states, course, optional) => {
    const next = new Map();
    for (const s of states.values()) {
      if (optional) next.set(`${s.Winter},${s.Spring},${s.Summer},${s.electives}`, s); // elective not chosen
      if (optional && s.electives === electiveSlots) continue;
      for (const term of termsFor(course)) {
        const used = s[term] + course.creditHours;
        if (used > TERM_CAPACITY[term]) continue;
        const n = { ...s, [term]: used, electives: s.electives + (optional ? 1 : 0) };
        next.set(`${n.Winter},${n.Spring},${n.Summer},${n.electives}`, n);
      }
    }
    return next;
  };

  let states = new Map([['0,0,0,0', { Winter: 0, Spring: 0, Summer: 0, electives: 0 }]]);
  for (const course of required) {
    states = place(states, course, false);
    if (states.size === 0) return { ...result, fits: false };
  }
  for (const course of electives) states = place(states, course, true);

  const fits = [...states.values()].some((s) => s.electives === electiveSlots);
  return { ...result, fits };
}

// The most extra hours this student can get this term (before subtracting earlier requests).
//   - probation: none
//   - Summer: none (the Summer limit of 10 hours is already the Summer allowance)
//   - never above MAX_TOTAL_HOURS in total
//   - not graduating within a year: at most NOT_GRADUATING_MAX_EXTRA
//   oneYear - result of checkOneYear;  season - the term's season
function getExtraHoursLimit(student, oneYear, season) {
  const allowance = getAllowance(student);
  const isSummer = season === 'Summer';
  const maxTotal = isSummer ? SUMMER_MAX_HOURS : MAX_TOTAL_HOURS;
  const room = Math.max(0, maxTotal - allowance.allowed);
  const graduatingWithinYear = oneYear.fits;

  let maxExtra = 0;
  if (allowance.canReceiveIncrease && !isSummer) {
    maxExtra = graduatingWithinYear ? room : Math.min(NOT_GRADUATING_MAX_EXTRA, room);
  }

  return {
    standard: allowance.standard,
    allowed: allowance.allowed,
    isProbation: allowance.isProbation,
    canReceiveIncrease: allowance.canReceiveIncrease,
    season,
    isSummer,
    maxTotal,
    maxExtra,
    graduatingWithinYear,
    remainingHours: oneYear.remainingHours,
    neededElectives: oneYear.neededElectives,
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
  if (limit.isSummer) {
    errors.push(`Extra hours cannot be requested in a Summer term: the Summer limit is ${SUMMER_MAX_HOURS} hours.`);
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
      detail: `${a.graduatingWithinYear ? 'Yes' : 'No'}: the ${a.remainingHours} hours still missing (counting ${REQUIRED_ELECTIVES} electives) ${
        a.graduatingWithinYear ? 'fit' : 'do not fit'
      } in one Winter (${TERM_CAPACITY.Winter} h), one Spring (${TERM_CAPACITY.Spring} h) and one Summer (${TERM_CAPACITY.Summer} h), so the student ${
        a.graduatingWithinYear
          ? `may add hours up to the ${a.maxTotal}-hour maximum`
          : `may add at most ${NOT_GRADUATING_MAX_EXTRA} hours above the standard allowance`
      }`,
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
  SUMMER_MAX_HOURS,
  NOT_GRADUATING_MAX_EXTRA,
  REQUIRED_ELECTIVES,
  TERM_CAPACITY,
  PRICE_PER_HOUR,
  CURRENCY,
  countsTowardLimit,
  seasonOfSemester,
  isOfferedInSeason,
  checkOneYear,
  getExtraHoursLimit,
  priceCourse,
  checkCourseHours,
  priceRequest,
  checkRequest,
};
