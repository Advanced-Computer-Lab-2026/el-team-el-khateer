# Extra hours (Reqs 83-87) - notes

Owner: M2 ([alighanim20](https://github.com/alighanim20)). Last updated 2026-11-11.

## 1. What is built

| Branch | Reqs | Status |
|---|---|---|
| `feature/extra-hours-request` | 83 | merged (PR #73) |
| `feature/extra-hours-review-list` | 84-86 | merged (PR #74) |
| `feature/extra-hours-decision` | 87 | merged (PR #75) |
| `fix/req-83-to-87` | answered open questions (section 3) | this branch |
| `feature/event-bus` | foundation (notification listeners) | done: `services/notificationListeners.js` |

**Backend**
- `models/ExtraHoursRequest.js` - the request (referenced by M3's `DeferredCharge` and M8's `PaymentTransaction`)
- `services/extraHoursRules.js` - every rule, as pure functions (no database)
- `controllers/extraHours.controller.js`, `routes/extraHours.routes.js` - req 83
- `controllers/extraHoursReview.controller.js`, `routes/extraHoursReview.routes.js` - reqs 84-87

**Frontend**
- `pages/ExtraHoursRequest.jsx` - advisor request form (`/extra-hours/new/:studentId`)
- `pages/ExtraHoursRequests.jsx` - coordinator list, search and filters (`/extra-hours-requests`)
- `pages/ExtraHoursRequestDetails.jsx` - details and approve / reject (`/extra-hours-requests/:id`)
- `components/extraHours/extraHoursLabels.js` - shared labels
- `pages/StudentDetails.jsx` (M5) - "Request extra hours" button for the student's own advisor

**Endpoints**

| Method | Route | Role | Req |
|---|---|---|---|
| GET | `/api/extra-hours/student/:studentId/options` | Advisor (own student), before the advising deadline | 83 |
| POST | `/api/extra-hours` `{ studentId, courses: [{ courseId, hours }], reason }` | Advisor (own student), before the advising deadline | 83 |
| GET | `/api/extra-hours-review?studentId=&advisor=&decision=&settlementOption=&settlementStatus=` | Coordinator (any time) | 84-86 |
| GET | `/api/extra-hours-review/:id` | Coordinator (any time) | 84 |
| PATCH | `/api/extra-hours-review/:id/decision` `{ decision: 'approved' \| 'rejected', note }` | Coordinator (any time) | 87 |

**Request lifecycle**
- `status`: `pending` -> `approved` | `rejected` (87) | `withdrawn` (96, by the requesting advisor while pending, `PATCH /api/extra-hours/:id/withdraw`); an approved request -> `cancelled` (102).
- `settlementOption`: `null` | `pay_now` | `defer` (chosen by the student, reqs 88-92).
- `settlementStatus`: `not_due` -> `unpaid` (on approval) -> `paid` | `deferred`; later `refunded` | `cancelled`.
- `hoursActive` (virtual): true only when `status` is `approved` and `settlementStatus` is `paid` or `deferred`. Approval alone never activates
  hours and never adds courses to the schedule.

**Events emitted** (see `docs/EVENTS.md`)
- `extrahours.requested` `{ requestId, studentId, advisorId }` - after a request is created (83)
- `extrahours.decided` `{ requestId, studentId, decision }` - after approve / reject (87)

## 2. Rules as implemented

1. Probation students cannot receive extra hours (probation from M4's `creditHours.js`: GPA >= 3.7, else `academicStanding`).
2. Winter / Spring: allowed + extra hours may not exceed **34**.
3. **Summer: no extra hours.** The Summer limit is **10** hours, which is already the Summer allowance.
4. **Graduating within one year** (a "graduation case"): the courses still missing from the degree fit in **one Winter
   (34 h), one Spring (34 h) and one Summer (10 h)**.
   - Missing courses = the student's remaining courses (M10: not passed, not currently taken).
   - Only **4 electives** count, minus electives already passed or being taken. The bachelor project has no credit hours.
   - Odd-semester courses go in Winter, even-semester courses in Spring, and any course may go in Summer
     (no course lists Summer in `offeringSeasons`, so Summer accepts any course). Courses are never split between terms.
5. A graduation case may add hours up to 34 in Winter / Spring. Anyone else: at most **+3** above the standard allowance.
6. Requestable courses: the student's **remaining courses that run this season** - odd semesters in Winter, even in
   Spring. Electives only while the student still needs some of the 4. Passed courses never.
7. A request is for the **extra hours the student is missing**, not a whole course: 1 to the course's credit hours
   (the form starts at 1). Example: 3 hours free, a 4-credit course -> request 1 extra hour.
8. Price per extra hour: **EGP 1,000** if the course is repeated (= failed before), **EGP 800** if new.
9. Pending and approved requests of the same term count toward the limit; rejected, withdrawn, cancelled and refunded
   ones do not.
10. Only the student's **assigned advisor** can request. Requests are blocked after the **advising deadline**; the
    coordinator can list, open and decide at any time.
11. Req 87: approval re-checks rules 1-9 against the student's current data and recalculates the itemized cost.

## 3. Answered questions (2026-11-11)

| # | Question | Answer | Change in `fix/req-83-to-87` |
|---|---|---|---|
| 1 | Graduating within one year | Missing courses fit in one Winter, one Spring and one Summer (34 / 34 / 10) | `checkOneYear()` replaces "this + next semester's allowance" |
| 2 | Electives | Only 4 needed (2 + 2, or split e.g. 3 + 1) | Only 4 electives count; electives stop being requestable once 4 are done |
| 3 | Bachelor project, 38 h in semester 10 | Project has no credit hours; electives are a pick-4 list | Covered by 1 and 2 |
| 4 | Repeated course | Passed courses can never be requested, so repeated = failed | No change (already so) |
| 5 | Odd / even | Even courses never in the odd season and vice versa | Used in the one-year check and the course list |
| 6 | Which courses / offered / draft | Remaining courses offered this season; the draft does not matter | Course list and server check filter by season |
| 7 | Which advisor | Only the assigned advisor | No change |
| 8 | Deadline | Advisor blocked after the advising deadline; coordinator decides any time | No change (confirmed by test) |
| 9 | Partial hours | A request is for the missing extra hours, 1 to the course's credit hours | Form starts at 1 hour; no backend change |
| - | Summer | Limit 10 hours = allowance, so no extra hours | `getExtraHoursLimit` gives 0 in Summer, with a clear message |

Effect on seeded data: 64-10006 (semester 7) was 70 missing hours (all 10 electives) and +3; it is now **46** hours
(4 electives), a graduation case, and may add up to **+6** (28 -> 34).

## 4. Still open

### A. Requirements / TA
1. **Response note**: required for approval too, or only for rejection? (Currently required for both.)
2. **Rates**: always fixed at EGP 1,000 / 800, or per term or set by an admin?
3. **Catalogue**: CS and DMET are identical in the seed data - intended?
4. **Summer in the one-year check**: may any course be taken in Summer? (Assumed yes, since no course lists Summer.)

### B. Agreement with teammates
5. **M3 (88, 90, 92) and M8 (91, 93, 102)**: use exactly `settlementOption` (`pay_now`, `defer`), `settlementStatus`
   (`unpaid`, `paid`, `deferred`, `refunded`, `cancelled`) and `settledAt`; only settle requests with
   `status: 'approved'` and `settlementStatus: 'unpaid'`.
6. **M4**: `getHoursSummary(student, { extraHours })` should receive the sum of `hours` of the term's requests with
   `hoursActive` true - never approved-only ones. Summer allowance (10) belongs in `creditHours.js`.
7. **M10**: Academic history's "remaining hours" still counts all 10 electives; answer 2 says only 4 are needed.
8. **Who adds the courses to the usable schedule after settlement?** Not covered by reqs 83-87.
9. **M1**: `navItems.js` shows "Extra-hours requests" to advisors, but 84-86 are coordinator-only (advisors see a
   message). DONE: advisors now get their own list at the same path (reqs 95, 96).
10. **M5**: a "Request extra hours" button was added to `StudentDetails.jsx`.

### C. Remaining M2 work
11. DONE: `services/notificationListeners.js` builds the notification text from the database (see EVENTS.md).
12. DONE: req 96. `PATCH /api/extra-hours/:id/withdraw` (only the requesting advisor, atomic on `status: pending`, otherwise 409). Advisors list their own requests (status, history, Withdraw button) at `/extra-hours-requests` (`GET /api/extra-hours-student/advisor/mine`) and on Student Details.
13. DONE: req 102 cancellation. `POST /api/financial-reversals/:requestId/cancel-request { reason }` (Coordinator / Administrator, reason required) moves an approved request (unpaid, paid or deferred) to `status: cancelled` with `cancelledAt / cancelledBy / cancellationReason`, atomically. Its hours stop counting at once (every allowance check only counts `status: approved`). An unpaid request becomes `settlementStatus: cancelled`; a paid one is then refunded (`/refund`) and a deferred one has its charge cancelled (`/cancel`). Each step emits an event (`extrahours.cancelled`, `extrahours.refunded`). The financial record page has Cancel request, then Refund / Cancel deferred charge, and the reversal history.
13b. Wallet: the balance is a `Wallet` document (`services/walletService.js`) debited with one atomic `{ balance: { $gte: amount } }` + `$inc`; `WalletTransaction` stays the ledger. Never write ledger rows directly.
13c. Course gating: a course that takes a draft above the standard allowance must belong to an approved request that is paid or deferred (`getRequestedCourseIds`; checked when a course is added and in the schedule validation).

### D. Housekeeping
14. `backend/.env.example` contains a real SMTP account; revoke that app password and use placeholders.
15. End-to-end test: `docs/extra-hours-tests/test-extra-hours.js` (42 checks, all passing on 2026-11-11).
