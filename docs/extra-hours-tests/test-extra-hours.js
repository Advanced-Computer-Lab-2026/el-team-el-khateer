// End-to-end check of reqs 83-87 with the answered open questions. Run from backend/:
//   node <path>/test-extra-hours.js
// Uses the seeded accounts. Everything it changes (requests, a GPA, a deadline) is put back at the end.
const path = require('path');
const backend = process.cwd();
require(path.join(backend, 'node_modules/dotenv')).config({ path: path.join(backend, '.env') });
const mongoose = require(path.join(backend, 'node_modules/mongoose'));
const app = require(path.join(backend, 'src/app'));
const ExtraHoursRequest = require(path.join(backend, 'src/models/ExtraHoursRequest'));
const AdvisingSchedule = require(path.join(backend, 'src/models/AdvisingSchedule'));
const AcademicRecord = require(path.join(backend, 'src/models/AcademicRecord'));
const User = require(path.join(backend, 'src/models/User'));
const Term = require(path.join(backend, 'src/models/Term'));
const { getCurrentTerm } = require(path.join(backend, 'src/services/termService'));
const { getRemainingCourses } = require(path.join(backend, 'src/services/remainingCourses'));
const eventBus = require(path.join(backend, 'src/services/eventBus'));

const PORT = 5057;
const BASE = `http://localhost:${PORT}/api`;
let passed = 0;
let failed = 0;
function check(label, ok, extra = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  -> ${extra}` : ''}`);
}
async function call(method, p, token, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'Password123!' })).data.token;

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const server = app.listen(PORT);
  const created = [];
  const events = [];
  eventBus.on('extrahours.requested', (p) => events.push(['requested', p]));
  eventBus.on('extrahours.decided', (p) => events.push(['decided', p]));

  const s6 = await User.findOne({ studentId: '64-10006' });
  const originalGpa = s6.gpa;
  const term = await getCurrentTerm();
  const originalDeadline = term.advisingDeadline;

  try {
    const [a1, a4, coord] = await Promise.all(['mona.abdelrahman', 'khaled.ragab', 'coordinator'].map((n) => login(`${n}@guc.edu.eg`)));
    const post = (token, studentId, courses, reason = 'Missing hours to graduate') =>
      call('POST', '/extra-hours', token, { studentId, courses, reason });
    const options = (token, sid, qs = '') => call('GET', `/extra-hours/student/${sid}/options${qs}`, token);
    const decide = (id, body, token = coord) => call('PATCH', `/extra-hours-review/${id}/decision`, token, body);
    const keep = (r) => r.data.request && created.push(r.data.request._id);

    console.log(`Current term: ${term.season} ${term.academicYear}\n`);
    console.log('== Req 83: access');
    check('no token -> 401', (await options(null, '64-10006')).status === 401);
    check('coordinator -> 403', (await options(coord, '64-10006')).status === 403);
    check("another advisor's student -> 403", (await options(a4, '64-10006')).status === 403);
    check('unknown student -> 404', (await options(a1, '64-99999')).status === 404);

    console.log('\n== Req 83: limits (answers 1-3, 7)');
    const opt = (await options(a1, '64-10006')).data;
    const L = opt.limit;
    console.log(`      64-10006: allowed ${L.allowed}, missing ${L.remainingHours} h (needs ${L.neededElectives} electives), graduating ${L.graduatingWithinYear}, maxExtra ${L.maxExtra}`);
    check('only 4 electives counted in the missing hours', L.neededElectives <= 4 && L.remainingHours <= 78, `${L.remainingHours} h`);
    check('graduation case may go up to 34 (maxExtra = 34 - allowed)', L.graduatingWithinYear ? L.maxExtra === 34 - L.allowed : L.maxExtra === Math.min(3, 34 - L.allowed));
    const o4 = (await options(a4, '64-10004')).data.limit;
    console.log(`      64-10004: allowed ${o4.allowed}, missing ${o4.remainingHours} h, graduating ${o4.graduatingWithinYear}, maxExtra ${o4.maxExtra}`);
    check('not graduating within a year -> at most +3', !o4.graduatingWithinYear && o4.maxExtra === Math.min(3, 34 - o4.allowed));
    const o1 = (await options(a1, '64-10001')).data.limit;
    check('probation student -> maxExtra 0', o1.isProbation && o1.maxExtra === 0);

    console.log('\n== Req 83: requestable courses (answers 4-6)');
    const parity = term.season === 'Winter' ? 1 : 0;
    check(`all listed courses run in ${term.season} (semester parity)`, opt.courses.every((c) => c.recommendedSemester % 2 === parity), opt.courses.map((c) => `${c.code}:s${c.recommendedSemester}`).join(' '));
    const records = await AcademicRecord.find({ student: s6._id }).populate('course', '_id type').lean();
    const remaining = await getRemainingCourses(s6, records.filter((r) => r.course));
    const wrongSeason = remaining.find((c) => c.recommendedSemester % 2 !== parity);
    if (wrongSeason) {
      const r = await post(a1, '64-10006', [{ courseId: wrongSeason._id, hours: 1 }]);
      check(`course from the other season (${wrongSeason.code}) -> 400`, r.status === 400, r.data.message);
    }
    const passedRec = records.find((r) => r.status === 'completed' && r.course);
    if (passedRec) {
      const r = await post(a1, '64-10006', [{ courseId: passedRec.course._id, hours: 1 }]);
      check('already passed course -> 400', r.status === 400);
    }

    console.log('\n== Req 83: requested hours (answer 9)');
    const [cA, cB] = opt.courses;
    check('hours 0 -> 400', (await post(a1, '64-10006', [{ courseId: cA._id, hours: 0 }])).status === 400);
    check('hours above credit hours -> 400', (await post(a1, '64-10006', [{ courseId: cA._id, hours: cA.creditHours + 1 }])).status === 400);
    check('hours 1.5 -> 400', (await post(a1, '64-10006', [{ courseId: cA._id, hours: 1.5 }])).status === 400);
    check('no reason -> 400', (await call('POST', '/extra-hours', a1, { studentId: '64-10006', courses: [{ courseId: cA._id, hours: 1 }] })).status === 400);
    const over = opt.courses.reduce((acc, c) => acc.concat({ courseId: c._id, hours: c.creditHours }), []);
    const overR = await post(a1, '64-10006', over);
    check(`more than ${opt.hoursLeft} hours -> 400`, overR.status === 400, overR.data.message);
    const ok = await post(a1, '64-10006', [{ courseId: cA._id, hours: 1 }, { courseId: cB._id, hours: 1 }]);
    keep(ok);
    const expected = [cA, cB].reduce((s, c) => s + c.pricePerHour, 0);
    check('1 h + 1 h request -> 201, priced per extra hour', ok.status === 201 && ok.data.request.hours === 2 && ok.data.request.amount === expected, `${ok.data.request?.hours} h, EGP ${ok.data.request?.amount}`);
    check('saved snapshot has graduating + neededElectives', ok.data.request?.allowance?.neededElectives !== undefined);
    check('second request while pending -> 409', (await post(a1, '64-10006', [{ courseId: cA._id, hours: 1 }])).status === 409);
    check('extrahours.requested emitted', events.some(([e]) => e === 'requested'));

    console.log('\n== Answer 8: deadline');
    await Term.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 86400000) } });
    const late = await options(a1, '64-10006');
    check('advisor blocked after the advising deadline -> 403', late.status === 403, late.data.message);
    const list = await call('GET', '/extra-hours-review', coord);
    check('coordinator can still list after the deadline', list.status === 200);
    const approve = await decide(ok.data.request._id, { decision: 'approved', note: 'Approved after the deadline.' });
    check('coordinator can still approve after the deadline', approve.status === 200 && approve.data.request.status === 'approved', approve.data.message);
    await Term.updateOne({ _id: term._id }, { $set: { advisingDeadline: originalDeadline } });

    console.log('\n== Req 87: approval effects');
    const ar = approve.data.request;
    check('approved -> settlementStatus unpaid, hoursActive false', ar.settlementStatus === 'unpaid' && ar.hoursActive === false);
    check('decide again -> 409', (await decide(ar._id, { decision: 'rejected', note: 'x' })).status === 409);
    check('advisor cannot decide -> 403', (await decide(ar._id, { decision: 'rejected', note: 'x' }, a1)).status === 403);
    const schedules = await AdvisingSchedule.find({ student: s6._id }).lean();
    check('approval does not add courses to the schedule', schedules.every((s) => !s.courses.some((c) => String(c.course) === String(cA._id))));

    const r2 = await post(a1, '64-10006', [{ courseId: cA._id, hours: 1 }]);
    keep(r2);
    check('a second request fits in the hours left', r2.status === 201, r2.data.message);
    await User.updateOne({ _id: s6._id }, { gpa: 3.9 });
    const probe = await decide(r2.data.request._id, { decision: 'approved', note: 'x' });
    check('approval re-checks: student now on probation -> 409', probe.status === 409, probe.data.message);
    await User.updateOne({ _id: s6._id }, { gpa: originalGpa });
    check('no note -> 400', (await decide(r2.data.request._id, { decision: 'rejected' })).status === 400);
    const rej = await decide(r2.data.request._id, { decision: 'rejected', note: 'Not needed.' });
    check('reject -> rejected / not_due', rej.data.request?.status === 'rejected' && rej.data.request?.settlementStatus === 'not_due');
    check('extrahours.decided emitted twice', events.filter(([e]) => e === 'decided').length === 2);

    console.log('\n== Reqs 84-86: list, search, filters');
    const r4opt = (await options(a4, '64-10004')).data;
    const r4 = await post(a4, '64-10004', [{ courseId: r4opt.courses[0]._id, hours: 1 }]);
    keep(r4);
    const ids = async (qs) => ((await call('GET', `/extra-hours-review${qs}`, coord)).data.requests || []).map((r) => r.student.studentId + '/' + r.status);
    const all = await call('GET', '/extra-hours-review', coord);
    check('advisor cannot list -> 403', (await call('GET', '/extra-hours-review', a1)).status === 403);
    check('list has all 3 test requests, newest first', all.data.requests.length >= 3 && new Date(all.data.requests[0].createdAt) >= new Date(all.data.requests[1].createdAt));
    const one = all.data.requests.find((r) => r.student.studentId === '64-10004');
    check('each request has student, advisor, courses, eligibility, cost, decision, settlement, date',
      ['student', 'advisor', 'courses', 'hours', 'amount', 'eligibility', 'status', 'settlementOption', 'settlementStatus', 'createdAt'].every((k) => k in one));
    check('search 10004 (partial)', (await ids('?studentId=10004')).every((x) => x.startsWith('64-10004')));
    const adv1 = all.data.filters.advisors.find((a) => a.email === 'mona.abdelrahman@guc.edu.eg');
    check('filter by advisor', (await ids(`?advisor=${adv1._id}`)).every((x) => x.startsWith('64-10006')));
    check('filter by decision approved', (await ids('?decision=approved')).every((x) => x.endsWith('/approved')));
    check('filter by settlement option none', (await ids('?settlementOption=none')).length >= 3);
    check('filter by settlement status unpaid', (await ids('?settlementStatus=unpaid')).every((x) => x.endsWith('/approved')));
    check('invalid filter -> 400', (await call('GET', '/extra-hours-review?decision=maybe', coord)).status === 400);
    const det = await call('GET', `/extra-hours-review/${ar._id}`, coord);
    const grad = det.data.request.eligibility.find((c) => c.rule.startsWith('Graduating'));
    check('details show the one-year check', grad && /Winter.*Spring.*Summer/.test(grad.detail), grad?.detail);
    for (const c of det.data.request.eligibility) console.log(`      ${c.passed === null ? 'i ' : c.passed ? 'OK' : 'NO'} ${c.rule} | ${c.detail}`);
  } finally {
    await User.updateOne({ _id: s6._id }, { gpa: originalGpa });
    await Term.updateOne({ _id: term._id }, { $set: { advisingDeadline: originalDeadline } });
    await ExtraHoursRequest.deleteMany({ _id: { $in: created } });
    console.log(`\n${passed} passed, ${failed} failed. Cleaned up ${created.length} request(s); GPA and deadline restored.`);
    server.close();
    await mongoose.disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});