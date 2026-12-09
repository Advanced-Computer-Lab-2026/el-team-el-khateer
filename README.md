# University Schedule Management System — El Team El Khateer

A web system for university scheduling and academic advising, built with the MERN stack by Team El Khateer for CSEN 703 — Advanced Computer Lab. It manages students, advisors, academic terms, the course catalogue, course offerings, standard schedule templates, student schedules, scheduling preferences, wallets, notifications, academic history and transcripts (Sprint 1), and, since Sprint 2, the full advising workflow: advisor-built schedules, slot changes, whole-schedule swaps, extra credit hours with payment, mandatory-course removals, graduation plans and exit exams, calendar sync, reminders, a pending-work dashboard and a schedule history. Five newer features sit on top of that: **SchedulePal** (scheduling preferences typed in plain words), **advisor office hours**, **chain swaps**, a **quiz calendar** and **quiz clash response**.

**Repository:** https://github.com/Advanced-Computer-Lab-2026/el-team-el-khateer

## Table of Contents

1. [Motivation](#motivation)
2. [Build Status](#build-status)
3. [What's New in Sprint 2](#whats-new-in-sprint-2)
4. [What's New: Five Extra Features](#whats-new-five-extra-features)
5. [Code Style](#code-style)
6. [Screenshots](#screenshots)
7. [Tech and Frameworks Used](#tech-and-frameworks-used)
8. [Features](#features)
9. [Code Examples](#code-examples)
10. [Installation](#installation)
11. [API Reference](#api-reference)
12. [Tests](#tests)
13. [How to Use](#how-to-use)
14. [Contribute](#contribute)
15. [Credits](#credits)
16. [License](#license)

---

## Motivation

Scheduling and advising at a university involve many people and many rules: students with different types, advisors who must be assigned and tracked, terms with deadlines, courses with prerequisites, and offerings with limited seats. Doing this by hand is slow and error-prone.

This project was built as a team coursework project for CSEN 703 — Advanced Computer Lab at the GUC. It gave a team of ten the chance to build a realistic full-stack system in sprints, with role-based access, shared data models, and a Git and pull-request workflow, while solving a problem every student and advisor knows.

---

## Build Status

The Sprint 1 and Sprint 2 requirements (Reqs 1 to 128) are implemented and merged into the `main` branch, which always holds the final version of the latest finished sprint. The five extra features described in [What's New: Five Extra Features](#whats-new-five-extra-features) are merged too. The rest of the Sprint 3 requirements are not part of this build.

The issues below are known. If you run into one of them, it is not a mistake in your setup.

- **SchedulePal:** it needs `GROQ_API_KEY` in `backend/.env`. Without it SchedulePal answers 503 and the Preferences page keeps working with manual editing. The model only proposes preferences; nothing is saved until the student saves.
- **Quiz calendar and clashes:** a quiz reaches only the students whose **processed** schedule in that term contains the course, the same rule as calendar sync. Students with a draft or reviewed schedule do not see it yet.
- **Chain swaps:** the Chain swaps section on the Swaps page does not refresh after you post a request or complete a chain until you reload the page.
- **Email:** OTP codes, advisor emails and notification emails are sent through real SMTP (`nodemailer`). They need the `SMTP_*` settings in `backend/.env`; without them the backend only prints each email as an `[EMAIL STUB]` line in the server terminal. While `MAIL_REDIRECT_STUDENT_TO` or `MAIL_REDIRECT_STAFF_TO` is set, every student or staff email goes to that test address instead of the real recipient, so remove them before sending to real users.
- **Calendar sync (Req 116):** it needs Google OAuth credentials in `backend/.env` and a student whose schedule is processed. The Google Cloud client must list `http://localhost:5000/api/calendar/google/callback` as a redirect URI, and while the Google app is in "Testing" mode your Google account must be added as a test user.
- **Payments (Reqs 90 to 94):** the third-party gateway is a sandbox. No card numbers, CVVs or gateway passwords are stored.
- **No database transactions:** the project runs against a standalone MongoDB, so multi-step actions (assigning an advisor, approving a slot change, completing a swap, paying or refunding extra hours) use conditional updates instead of transactions. A crash half-way through can leave a partial change.
- **Offering edits and existing schedules:** changing a slot of a published offering does not move students whose schedules already use it.
- **Interpretations:** the sheet leaves some rules open, so the team chose: the probation allowance is 75% of the standard allowance, rounded up; Summer terms are capped at 10 hours; "Ready to Process" and the wording of the blocking steps are the team's reading of the workflow. The last update time comes from the schedule's `updatedAt`, and when a student has schedules in several terms the most recently updated one is used.
- **Deadlines:** the deadline middleware must be added to each route by the feature that needs it.
- **Deleting a course** does not check whether a course offering uses it.
- **Course codes** are stored in uppercase, so `CHEMp 102` from the curriculum sheet is stored as `CHEMP 102`.
- **Catalogue gaps:** the 10 elective codes and the Seminar code (`CSEN 1004`) were assigned by the team, because the curriculum sheet lists them only as placeholders. Semester 8 (bachelor project) has no courses in the catalogue, matching the curriculum sheet.
- **Academic history:** the Student Details page has no link to Academic history yet (staff use the student ID box), and the GPA shown is the seeded value, not calculated from grades.
- **Automated tests:** there is no automated test suite. Behaviour was checked with HTTP scripts, the manual steps in [Tests](#tests) and screenshots.
- **The requirements sheet** lists Req 13's dependency as a date (`2026-11-12`). It should read "11, 12" (add and remove advisor).

---

## What's New in Sprint 2

Sprint 2 turns the Sprint 1 foundation into the complete advising workflow. It covers the 82 requirements the sheet marks as Sprint 2: Reqs 24, 35 to 48, 59, 60 and 62 to 127 (except 89).

**Advising schedules (Reqs 59 to 63, 70 to 82)**
- Advisors and coordinators create an open draft schedule for an advising student and see the student's advising reason, credit-hour allowance and bachelor-project status.
- They pick the mandatory courses first, then add or remove eligible courses, assign lecture, tutorial and lab slots with live seat counts, and change or remove assigned slots.
- A validation panel lists every blocking issue. A schedule moves **Draft → Ready for Student Review → Processed**, and a processed schedule can be **reopened with a reason**.
- The bachelor project (Req 60) can be added to an eligible student for Winter or Spring.

**Slot changes (Reqs 40 to 48)**
- Advising students request a change to one assigned slot, track it and withdraw it. Advisors and coordinators search, filter, compare alternatives (seats and clashes) and approve or reject it.

**Whole-schedule swaps (Reqs 35 to 39)**
- Normal students post a swap request for the groups they want, see open requests they can complete, complete one, track their own and withdraw them.

**Extra hours and payments (Reqs 83 to 102, 127)**
- Advisors request extra hours; probation students cannot receive them. Coordinators review the eligibility checks and itemized cost and approve or reject.
- Students choose to pay now (wallet or sandbox gateway, with retry) or add the amount to the next installment, and download a receipt or deferred-payment confirmation.
- Coordinators and administrators search, filter, open and export financial records, and refund or cancel a cancelled request's charge.

**Mandatory removals, graduation plans and exit exams (Reqs 64 to 69, 103 to 115)**
- Advisors request removing a mandatory course; coordinators decide. An approved removal leaves the course out of the candidate list until that term ends.
- Advisors build graduation plans with up to three terms of courses, save drafts, submit, and request exit exams. Coordinators search, filter, accept or reject. Students see their accepted plan and exit-exam status.

**Notifications, calendar and monitoring (Reqs 116 to 126)**
- Event-driven notifications for swaps, schedule review, slot changes, assignments, graduation plans and requests; a probation warning email after two consecutive probation semesters; advising-deadline reminders.
- Google Calendar sync of a processed schedule.
- A coordinator **pending-work dashboard** grouped by student type, request type and advisor.
- A **schedule history** of every processing and reopening, with filters, search and CSV export.

**Interface**
- A charcoal and lime theme, a grouped sidebar per role (for example Schedule, Extra hours and wallet, Academic record) with an icon on every item, and every page inside a centred, bordered card with tighter spacing.
- Redesigned Login, Profile, My advisor and Academic history pages.

Domain terms are defined in [`GLOSSARY.md`](GLOSSARY.md), the notification events in [`docs/EVENTS.md`](docs/EVENTS.md) and the extra-hours rules in [`docs/EXTRA_HOURS_NOTES.md`](docs/EXTRA_HOURS_NOTES.md).

---

## What's New: Five Extra Features

Five features were added on top of Sprint 2. Each one has its own routes and pages, and none of them changes how the Sprint 2 workflows behave.

### SchedulePal (advising students, advisors)

*Owner: M2. Extends Req 57 and Req 58.*

An advising student opens **Scheduling preferences** and types their timetable wishes in their own words, for example "I hate 8am classes, Saturdays and Thursdays off, group 4 please". An LLM (Groq) turns the sentence into the normal Req 57 preferences, shown as ranked cards: avoided and preferred times, days off, preferred days and groups, and a note. The student removes or reorders items, edits them manually, and saves.

- The model only **proposes**. Nothing is saved until the student clicks **Save preferences**, and the normal save endpoint checks everything again.
- Wishes the rules do not allow (for example skipping a mandatory course) are shown in a **Not applied** box instead of being saved.
- English and Arabic both work. Requests are rate limited and blocked after the advising deadline.
- The advisor sees the saved preferences on the student's details page together with the student's own words (Req 58).
- Setup, sentences to try and expected results: [`docs/SchedulePal_Testing.md`](docs/SchedulePal_Testing.md).

### Advisor office hours (advisors, advising students, coordinators)

*Owner: M3.*

Advisors publish meeting slots and advising students book them, so meetings no longer need an email thread.

- **Advisor** (**Office hours**): publish in-person or online slots with a time picker and preview, see upcoming and past slots, cancel a slot with a reason, and record each meeting's outcome (attended or no-show) with private notes and a summary for the student.
- **Advising student** (**My meetings**): see the open slots of their own advisor as a calendar-style list with time ranges and places, book one with a topic (schedule review, extra hours, graduation plan, probation or other) and a note, cancel a booking with a reason, and read the advisor's summary afterwards. A student holds one upcoming booking at a time. Online meeting links are shared only after booking.
- **Coordinator** (**Advising overview**): see every advisor's meetings, cancellations and notes, and who attended, missed or cancelled.
- When an advisor is removed or a student is reassigned, the future meetings are cancelled and both sides are told what to do next.
- Demo data is created by `npm run seed:all`.

### Chain swaps (normal students)

*Owner: M9. Extends the whole-schedule swaps of Reqs 35 to 39.*

A swap needs another student who wants exactly your group and offers theirs. When there is no direct match, the **Swaps** page looks for a **loop of three or four students** where each one gets a group they asked for.

- A student sees the chains that include their own open request and the group each person would get.
- Confirming a chain moves everyone in the loop in one **all-or-nothing** step: if any request changed in the meantime, nobody is moved.
- Every student in the loop is notified (`swap.chainCompleted` in [`docs/EVENTS.md`](docs/EVENTS.md)).

### Quiz calendar (coordinators, students)

*Owner: Reem.*

The coordinator enters a quiz **once** and every student taking the course sees it on their own calendar.

- **Coordinator** (**Quizzes**): pick a course, enter the date, time and room. The page shows how many students the course has. A quiz can be changed or cancelled with a reason.
- **Student** (**Quiz calendar**, both student types): all quizzes of the courses in their processed schedule.
- Every affected student is notified when a quiz is added, changed or cancelled.

### Quiz clash response (coordinators, students)

*Owner: Reem. Builds on the quiz calendar.*

When two quizzes overlap, the student reports it once and the coordinator answers once for everyone.

- **Student**: the calendar marks overlapping quizzes and offers **Report clash**. Several reports of the same quiz pair are grouped on one clash, so only the first report is needed.
- **Coordinator** (**Quiz clashes**, tabs *Waiting for an answer* and *Answered*): choose a **makeup** for one of the two quizzes (date, time, room and an optional note), or answer **no change** with a required reason.
- The answer is sent to **every student taking both courses**, whether or not they reported, and the calendar shows "Makeup instead" for the moved quiz.

---

## Code Style

No linter configuration is enforced, so follow the style of the surrounding files. The conventions used across the project are:

- **Backend:** Node.js with CommonJS modules (`require` and `module.exports`), organised as `routes` → `controllers` → `services` → `models`, with `middleware` for authentication, roles and deadlines.
- **Errors:** controllers throw `HttpError` and pass errors to `next(err)`, so every error goes through the same handler.
- **Pure logic:** calculations that several pages share, such as the workflow status and course validation, are pure functions in `services/` and never touch the database.
- **Notifications:** `notify()` never throws, so a failed notification cannot break the action that triggered it.
- **Frontend:** React function components, with one file per page in `pages/` and reusable pieces in `components/`.
- **Naming conventions:**
  - `camelCase` for variables, functions and object fields (`creditHours`, `parseCode`, `getCurrentTerm`).
  - `PascalCase` for React components and pages (`StudentDetails.jsx`, `TranscriptTable.jsx`) and for Mongoose model files (`AcademicRecord.js`, `User.js`).
  - Backend files: `name.controller.js` and `name.routes.js` for controllers and routes (`auth.controller.js`, `advisingStudents.routes.js`), `camelCase.js` for services, middleware and seeds (`notificationService.js`, `historyAccess.js`, `seedUsers.js`).
  - `UPPER_SNAKE_CASE` for constants and notification event keys (`COURSE_TYPES`, `ADVISOR_ADDED`).
  - `kebab-case` for URL paths (`/forgot-password`, `/unread-count`, `/mandatory-candidates`, `/academic-history`).
  - Course codes are stored in uppercase with one space (`CSEN 301`).

---

## Screenshots

**Login** — the centred sign-in page.

![Login](screenshots/login.png)

**Users (administrator)** — every account with its role and status, and a button to activate or deactivate it.

![Users page](screenshots/users.png)

**Students list (coordinator)** — workflow status, blocking step and last update for each student, with search, filters and a View schedule button on every row.

![Students list](screenshots/students.png)

**Pending work (coordinator)** — every student's workflow status and the requests waiting for a decision, grouped by student type, request type or advisor.

![Pending work](screenshots/pending-work.png)

**Schedule builder (advisor)** — eligible courses, live seat counts and slot assignment for an advising student's draft schedule.

![Schedule builder](screenshots/schedule-builder.png)

**Extra-hours requests (coordinator)** — requests with eligibility, decision, settlement option and status, with filters.

![Extra-hours requests](screenshots/extra-hours-requests.png)

**My schedule (advising student)** — the processed weekly schedule with rooms, a day off, and download and print buttons.

![My schedule](screenshots/schedule.png)

**Profile (advising student)** — account, student record and advising information in stacked sections.

![Profile](screenshots/profile.png)

**My advisor (advising student)** — the assigned advisor with email and copy buttons.

![My advisor](screenshots/my-advisor.png)

**Academic history (advising student)** — GPA and hours, completed courses folded by term, current and remaining courses.

![Academic history](screenshots/academic-history.png)

---

## Tech and Frameworks Used

| Layer | Technology |
|---|---|
| Database | MongoDB with Mongoose (MongoDB Compass for inspecting data) |
| Backend | Node.js, Express.js |
| Frontend | React, React Router, Vite |
| Email | `nodemailer` |
| Calendar sync | `googleapis` (Google OAuth) |
| CSV parsing | `csv-parse` |
| PDF generation | `pdfkit` |
| File upload | `multer` |
| Scheduled jobs | `node-cron` |
| Authentication | Token-based (`Authorization: Bearer <token>`) |

---

## Features

### Roles

| Role | Description |
|---|---|
| Normal student | Follows a standard schedule that is assigned to them. Can view it, download or print it, sync it to a calendar, swap the whole schedule with another group (also in a chain of three or four students), and see quizzes on a quiz calendar. |
| Advising student | Gets a schedule built by an advisor. Has a wallet, scheduling preferences, an assigned advisor, academic history and transcript, slot-change requests, extra hours and payments, a graduation plan and an exit exam. Types preferences with SchedulePal, books advisor office hours and sees quizzes on a quiz calendar. |
| Advisor | Advises students: builds their schedules, requests extra hours, mandatory removals, graduation plans and exit exams, and handles slot changes. Publishes office hours and records meeting outcomes. |
| Coordinator | Manages advisors and assignments, decides on requests (extra hours, removals, graduation plans, exit exams, slot changes), processes schedules, and monitors the pending-work dashboard and schedule history. Reviews advisors' office-hour meetings, enters quizzes and answers quiz clashes. |
| Administrator | Manages academic terms, the course catalogue and offerings, user accounts, financial records and the schedule history. Has read-only access to schedules. |

### Feature overview

| Area | Requirements | What it does |
|---|---|---|
| Authentication | Req 2 and login | Login and OTP password reset |
| Notifications | Reqs 5, 13, 119 | In-app notification list with a bell badge, advisor emails |
| Profile and advisors | Reqs 4, 11, 12, 14, 15 | Profile, advisor add and remove, assignment history, my advisor |
| Students | Reqs 6, 7, 8, 9 | Students list with workflow status, search, filters, details link |
| User accounts | Administrator | Users page listing every account with its role and status, with activate and deactivate buttons |
| Advising students | M5 | Advisor's student list and the Student Details page |
| Terms | Reqs 16, 17 | Academic terms with deadlines |
| Course catalogue | Reqs 18, 19, 20, 21, 128 | Course CRUD, validation, bulk CSV import |
| Offerings | Reqs 22, 23, 25, 26, 27 | Offerings and slots, publish and unpublish |
| Templates | Reqs 28, 29, 30 | Standard group templates and student assignment |
| Preferences and wallet | Reqs 57, 58, 89 | Scheduling preferences, advisor view, wallet history |
| Schedules | M9 | Weekly schedule view, swap, download and print |
| History and transcript | Reqs 54, 55, 56, 61 | Academic history, transcript, PDF, mandatory candidates |
| Advising info and bachelor project | Reqs 59, 60 | Advising reason, credit-hour allowance, bachelor project |
| Schedule builder | Reqs 62, 63, 70 to 79 | Draft schedules, mandatory and eligible courses, slot assignment, validation |
| Schedule lifecycle | Reqs 80, 81, 82 | Ready for Student Review, Process, Reopen with a reason |
| Schedule history | Reqs 123 to 126 | Processing and reopening history with filters, search and CSV export |
| Swaps | Reqs 35 to 39 | Whole-schedule swap requests for normal students |
| Slot changes | Reqs 40 to 48 | Request, review, compare alternatives and decide |
| Mandatory removals | Reqs 64 to 69 | Request and decide on removing a mandatory course |
| Extra hours | Reqs 83 to 87, 95, 96 | Request, eligibility checks, itemized cost, decision, withdraw |
| Payments and records | Reqs 88 to 94, 97 to 102, 127 | Pay by wallet or sandbox gateway or defer, receipts, financial records, refunds |
| Graduation plans and exit exams | Reqs 103 to 115 | Plans with three terms, drafts, submit, review, exit-exam requests and decisions |
| Notifications and reminders | Reqs 117 to 121 | Event notifications, probation warning, advising-deadline reminders |
| Calendar sync | Req 116 | Google Calendar sync of a processed schedule |
| Pending-work dashboard | Req 122 | Workflow status and requests awaiting action |
| Offerings duplication | Req 24 | Copy offerings from a previous term |
| SchedulePal | Extra feature (Req 57) | Type timetable wishes in plain words, review the proposed preferences, save |
| Office hours | Extra feature | Advisors publish slots, students book, outcomes and summaries, coordinator overview |
| Chain swaps | Extra feature (Reqs 35 to 39) | Loops of three or four students swap groups in one all-or-nothing step |
| Quiz calendar | Extra feature | Coordinator enters a quiz once, every student in the course sees it |
| Quiz clash response | Extra feature | Report overlapping quizzes, one coordinator answer reaches everyone affected |

### Sprint 2 ownership

Each stream below is owned by the member named in the owner comments of `backend/src/app.js` and the route files.

| Member | Sprint 2 streams |
|---|---|
| M1 | Schedule lifecycle (Reqs 80 to 82), schedule history (Reqs 123 to 125), final integration, the light GUC theme and sidebar redesign |
| M2 | Extra-hours request and Coordinator review (Reqs 83 to 87), probation warning (Req 118) |
| M3 | Student extra-hours view and payment choice (Reqs 88, 90, 92, 95, 97), graduation-plan submission, exit exams |
| M4 | Advising info and bachelor project (Reqs 59, 60), financial records list (Req 98), graduation-plan review, pending-work dashboard (Req 122) |
| M5 | Draft courses (Reqs 62, 71, 72, 74), slot-change review list |
| M6 | Eligible courses, schedule validation (Req 79), slot edit, reminders (Req 121), CSV exports (Reqs 126, 127) |
| M7 | Schedule slots (Reqs 75, 76), slot-change decisions, financial record details |
| M8 | Advising schedules, extra-hours payments (Reqs 91, 93, 94), financial reversals (Req 102), record search and filters |
| M9 | Whole-schedule swaps (Reqs 35 to 39), slot-change requests (Reqs 40 to 42), calendar sync (Req 116) |
| M10 | Mandatory courses (Req 63), mandatory removals (Reqs 64 to 69), graduation plans (Reqs 103 to 106) |

### Contributions by member

#### M1 ([jjanahassan](https://github.com/jjanahassan)) — Project setup, authentication and coordination

- Built the project skeleton (backend, frontend, authentication) and pushed it to `develop` for the team to branch from.
- Split the Sprint 1 requirements evenly across the ten members, with a branch name for each task, shared-branch pairs where two members touch the same area, and a per-member workflow to avoid clashes.
- Acted as scrum master: kept `develop` in sync, resolved merge conflicts and rejected pushes, and collected the AI chat logs on the `ai-chatlogs` branch.
- Prepared a test CSV for the course import (Req 128) that matches the importer's columns and allowed values (see [Course CSV Import Format](#course-csv-import-format)).

#### M2 ([alighanim20](https://github.com/alighanim20)) — OTP password reset, notifications and advisor emails

**Req 2 — Password reset with OTP**
- User model extended with hidden fields `resetPasswordOtp` and `resetPasswordExpires`.
- `authService.js` generates a 6-digit random code that expires after 10 minutes, sends it through the email service, checks the code and expiry, and hashes the new password on completion.
- `auth.controller.js` provides `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`.

**Req 5 — In-app notifications (all roles)**
- Model `Notifications.js`: recipient, type, title, message, isRead, readAt, related `{ kind, id }`, createdAt, indexed on `{ recipient, isRead, createdAt }`.
- `notificationService.js`: `notify()`, `notifyMany()`, `notifyRole()`, `getUserNotifications()`, `getUnreadCount()`, `markAsRead()`, `markAllAsRead()`. `notify()` never throws, so a failed notification cannot break the action that triggered it.
- Page `Notifications.jsx`: All / Unread filter, unread highlighting, mark one or all as read, load older notifications, loading, empty and error states.
- `NotificationBell` for the navbar with an unread badge that refreshes every 30 seconds.

**Req 13 — Advisor email when added to or removed from the advising system**
- Two email-only events, `ADVISOR_ADDED` and `ADVISOR_REMOVED`, sent through `emailService.sendEmail` after the advisor is saved, so a failed request never sends an email.
- Demo script: `node src/seed/seedAdvisorEmails.js [advisor-email]` sends both emails to the seeded advisors and changes no data.

#### M3 ([jolie-fouad](https://github.com/jolie-fouad)) — Profile and advisor management

- **Req 4 — Profile (all roles):** `GET /api/profile` returns the logged-in user's own information. Students also see student ID, type, major, semester, standing, assigned advisor (advising students only) and schedule status. The status comes from M4's `getStudentWorkflow`, the same calculation as the Students list. A draft schedule appears as "Not Started" to the student.
- **Req 11 — Add advisor (Coordinator):** enter an advisor's GUC email, confirm the full name shown, and add them (`POST /api/advisors`). Sends the Req 13 "added" email.
- **Req 12 — Remove advisor (Coordinator):** `DELETE /api/advisors/:email` sets `isInAdvisingSystem: false` without deleting the account or its history. The advisor can be added back. Sends the Req 13 "removed" email.
- **Req 14 — Assign or reassign advisor (Coordinator):** from the Advisors page or the Student Details dropdown (`PUT /api/advisors/assignments/:studentId`). Only the advisor changes, the schedule is untouched. Every change is stored in `AdvisorAssignment` and shown in a History panel. The advisor receives an in-app notification (Req 119).
- **Req 15 — My advisor (Advising student):** `GET /api/advisors/me` shows the assigned advisor's name and GUC email.

#### M4 ([Habibaaomarr](https://github.com/Habibaaomarr)) — Students list

- **Req 6:** `GET /api/students` (coordinator and administrator only) with the workflow status for each student. Built with the `StudentTable` component and the Students page.
- **Req 7:** search by student ID, name or email, case-insensitive and partial.
- **Req 8:** eight filters — student type, advisor, major, semester, academic standing, workflow status, blocking step and account status — usable alone or together with search, plus a Clear filters button.
- **Req 9:** each row is clickable (with keyboard support) and opens `/students/:id`.
- **Workflow status:** `workflowStatus.js` is a pure function shared with M3's profile page, fed by `workflowFacts.js`, which reads the `StudentSchedule` data. Schedules for all listed students are loaded in one query instead of one query per row. Workflow status and blocking step are filtered after calculation because they are not stored in the database. A "Schedule Not Assigned" status was added for normal students with no schedule.

#### M5 ([yayagamdalelghaya](https://github.com/yayagamdalelghaya)) — Advising students and Student Details

- `GET /api/advising-students` with search by student ID and name and a filter by major. Returns student ID and name, major, current semester, assigned advisor, workflow status and blocking step.
- Integrated the `MandatoryCandidates` component into the Student Details page, passing `student.studentId` (the university ID the backend queries by).
- Advisor student selection (`feature/advisor-student-select`).
- `seed:all` script and orchestration file that runs the seed scripts in sequence in separate Node.js processes (`chore/seed-all`).

#### M6 ([Mahmoud-Hameed](https://github.com/Mahmoud-Hameed)) — Academic terms and course catalogue

**Academic terms (Reqs 16, 17)**
- The administrator creates and updates terms. Each term has an academic year (for example `2026-2027`), a season (Winter, Spring or Summer), term start and end, teaching start and end, an advising deadline and a whole-schedule-swap deadline.
- Invalid dates are rejected (end before start, teaching dates or deadlines outside the term) and a second term with the same year and season is blocked.
- The terms list marks each deadline as open or passed. A reusable middleware blocks actions after a deadline.

**Course catalogue (Reqs 18, 19, 20, 21)**
- The administrator views, creates, updates and deletes courses. Each course has a code, name, credit hours, weekly lecture, tutorial and lab hours, type (core, elective, huma), faculty, the majors that take it with a recommended semester for each, offering seasons and prerequisites. Electives live in the same catalogue.
- Search by code or name, filter by type, major, semester and season.
- Validation: unique code, positive credit hours, every prerequisite must exist, a course cannot require itself, and prerequisites cannot form a loop. A course that is a prerequisite of another cannot be deleted.

Code samples for these features are under [Code Examples](#code-examples) and the tests under [Tests](#tests).

#### M7 ([aly005](https://github.com/aly005)) — Course offerings and bulk course import

- **Req 22 — Create offerings:** for a specific academic year and term, with instructor assignments, eligible majors and semesters, publication status, and lecture, tutorial and lab slots.
- **Req 23 — View offerings:** browse by academic term and see details and slots.
- **Req 25 — Update offerings and slots:** modify offering and slot details while enforcing timetable consistency and capacity constraints.
- **Req 26 — Delete offerings and slots:** deletion is blocked while students are still assigned.
- **Req 27 — Publish and unpublish:** controls availability for scheduling, graduation planning and slot-change requests. Unpublishing is blocked when it would invalidate an active or processed schedule.
- **Req 128 — CSV course import:** validates required columns and every row, reports errors per row, creates new courses and updates existing ones by course code without creating duplicates, and rejects the whole import if any row is invalid so nothing is imported partially. See [Course CSV Import Format](#course-csv-import-format).

#### M8 ([janaahmedibrahim15](https://github.com/janaahmedibrahim15)) — Preferences, wallet, templates and assignment

- **Wallet (Req 89):** `WalletTransaction` model, `GET /api/wallet` (advising students only, 401 or 403 otherwise), seed script `npm run seed:wallet`, and `Wallet.jsx` showing the balance and a history table (date, type, related request, amount, balance after).
- **Preferences (Req 57):** `SchedulingPreference` model, `GET` and `PUT /api/preferences/me`. Validation covers valid days, time ranges, no day both preferred and avoided, and priority order. The page has a priority ranking and a "not guaranteed" notice. The advising deadline check uses M6's `assertBeforeDeadline(termId, 'advising')` with the current term.
- **Preferences view (Req 58):** `GET /api/preferences/student/:studentId` for advisors and coordinators (any advising student, by `_id` or student number) and the `PreferencesPanel.jsx` component rendered on the Student Details page.
- **Templates (Reqs 28, 29):** `StandardGroup` model (term, major, semester, study group, entries of offering plus chosen slot ids, draft or published) and `template.controller.js` with list, get, create, update and an "available offerings" endpoint. Rules: published offerings only, same term, eligible for the major and semester, no time clashes, one template per term, major, semester and study group, and an empty template cannot be published.
- **Assignment (Req 30):** `groupAssignment.controller.js` assigns several students at once to a published template, reassigns them, and lists assignable students. It creates or updates the `StudentSchedule` as processed, takes and releases seats on each slot's `assignedCount`, and only accepts normal students of the matching major and semester. The page has an "Assign students" tab.

#### M9 ([JoannaAprahamian](https://github.com/JoannaAprahamian)) — Schedules and student services

- **Weekly schedule view:** calendar display of courses, lectures, tutorials, labs, locations and days off. Normal students see only their own processed standard schedule. Advising students see a completed draft only after an advisor or coordinator marks it ready for review, and the final schedule once processed. Advisors and coordinators see advising students' drafts and schedules. Administrators have read-only access.
- **Registered courses and credit hours:** normal and advising students see their registered courses, each course's credit hours and the total.
- **Course details:** select a registered course to see its assigned lecture, tutorial and lab.
- **Schedule swapping:** finds eligible destination groups for a whole-schedule swap (normal students only). Eligible groups match the student's semester, major, registered course set and group capacity.
- **Download and print:** normal and advising students can download or print processed schedules. Advising students cannot print or download drafts that are not processed.
- **Data:** contributed to the scheduling data models, the preferences feature and the wallet, and prepared processed sample schedules in the seed data.

#### M10 ([laraahmeddd](https://github.com/laraahmeddd)) — Academic history and transcript

- **Req 54 — Academic history** (`/academic-history`): student info (name, student ID, major, GPA, current semester, completed hours, advisor) and three sections — completed courses with grades, current courses, and remaining courses. Remaining courses are the major's courses not yet passed and not currently taken, each with semester, type, credit hours, prerequisites and offering seasons, plus total remaining hours. Completed hours count passed courses only, and a failed course stays in remaining. Advisors and coordinators search by student ID (`/academic-history?studentId=64-10001`).
- **Req 55 — Transcript** (`/transcript` for students; at the bottom of Academic history for advisors and coordinators): a year selector listing only attended years, courses grouped by Winter, Spring and Summer, with grade, first makeup, second makeup, final grade and result (Passed, Failed or In progress). Final grade is the second makeup, else the first makeup, else the term grade.
- **Req 56 — Transcript PDF:** a Download Transcript PDF button built from the same data as the screen, with one table per season (pdfkit).
- **Req 61 — Mandatory-course candidates:** advisors and coordinators only. *Failed* means the latest attempt has a failing final grade and the course is not being retaken now. *Unattended* means a core or humanities course from an earlier semester that the student never took. Shows reason, semester, course, credit hours, last grade, last term, offering seasons and total hours.
- **Access rules (Reqs 54–56):** an advising student sees only their own history, transcript and PDF. Advisors and coordinators see any advising student, including other advisors' students. Normal students and administrators get 403. An unknown student ID returns 404.

---

## Code Examples

The functions below come from `backend/src/services/courseValidator.js`, which validates courses and powers the CSV import (Req 128) and the course catalogue (Reqs 18–21).

### Functions

**1. `parseCode` — normalise a course code**

```js
function parseCode(raw) {
  const match = String(raw).trim().replace(/\s+/g, ' ').match(/^([A-Za-z]{2,6}) ?(\d{3,4})$/);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : null;
}
```

**2. `normalizeHeader` and `splitList` — match loose header names and split multi-value cells**

```js
const normalizeHeader = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
const splitList = (text) => String(text).split(/[|;/]/).map((t) => t.trim()).filter(Boolean);
```

**3. `readCsv` — parse the file, detect the delimiter and map header columns**

```js
function readCsv(buffer) {
  const text = buffer.toString('utf8');
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
  const count = (ch) => firstLine.split(ch).length - 1;
  const delimiter = count(';') > count(',') ? ';' : ',';

  let records;
  try {
    records = parse(text, { bom: true, delimiter, skip_empty_lines: true, trim: true, relax_column_count: true, info: true });
  } catch (err) {
    throw new HttpError(400, `The file is not a valid CSV (${err.message}).`);
  }
  if (records.length === 0) throw new HttpError(400, 'The file is empty.');

  const header = records[0].record;
  const columnOf = {};
  header.forEach((cell, i) => {
    const key = HEADER_LOOKUP[normalizeHeader(cell)];
    if (!key) return;
    if (key in columnOf) throw new HttpError(400, `The column "${key}" appears more than once in the header row.`);
    columnOf[key] = i;
  });

  const missing = REQUIRED.filter((key) => !(key in columnOf));
  if (missing.length) throw new HttpError(400, `Missing required column(s): ${missing.join(', ')}.`);
  if (records.length === 1) throw new HttpError(400, 'The file has a header row but no courses.');

  return records.slice(1).map(({ record, info }) => ({ line: info.lines, cells: record, columnOf, width: header.length }));
}
```

**4. `parseRow` — validate one row and build the course (shortened)**

```js
function parseRow(row) {
  const get = (key) => (key in row.columnOf ? String(row.cells[row.columnOf[key]] ?? '').trim() : undefined);
  const errors = [];
  const rawCode = get('code');
  const code = parseCode(rawCode);
  const fail = (message) => errors.push({ row: row.line, code: code || rawCode || '', message });

  if (row.cells.length !== row.width) {
    fail(`The row has ${row.cells.length} cells but the header has ${row.width}.`);
    return { errors, code };
  }
  if (!rawCode) fail('Course code is required.');
  else if (!code) fail(`Invalid course code "${rawCode}".`);

  const type = (get('type') || '').toLowerCase();
  if (!type) fail('Course type is required.');
  else if (!COURSE_TYPES.includes(type)) fail(`Invalid course type "${get('type')}".`);

  // ... the same pattern validates name, credit hours, majors, recommended
  // semesters (1-10), offering seasons and prerequisites ...

  if (errors.length) return { errors, code };
  return { errors, code, course: { code, name, creditHours, type, majors, offeringSeasons: seasons, prerequisiteCodes } };
}
```

**5. `validateRows` — validate every row and reject duplicate codes in the file**

```js
function validateRows(rows) {
  const courses = [];
  const errors = [];
  const fileCodes = new Set();
  const firstLineOf = new Map();

  rows.forEach((row) => {
    const parsed = parseRow(row);
    errors.push(...parsed.errors);
    if (!parsed.code) return;
    if (firstLineOf.has(parsed.code)) {
      errors.push({ row: row.line, code: parsed.code, message: `Duplicate course code: ${parsed.code}.` });
      return;
    }
    firstLineOf.set(parsed.code, row.line);
    fileCodes.add(parsed.code);
    if (parsed.course) courses.push(parsed.course);
  });

  return { courses, errors, fileCodes };
}
```

**6. `validateCourse` — reuse the CSV rules when a course is created or edited in the catalogue**

```js
async function validateCourse(data, _courseId) {
  const majorString = data.majors
    ? (Array.isArray(data.majors)
        ? data.majors.map(m => `${m.major}:${m.recommendedSemester}`).join('|')
        : data.majors)
    : '';
  const seasonString = data.offeringSeasons
    ? (Array.isArray(data.offeringSeasons) ? data.offeringSeasons.join('|') : data.offeringSeasons)
    : '';

  const mockRow = {
    line: 1,
    width: 8,
    columnOf: { code: 0, name: 1, creditHours: 2, type: 3, major: 4, recommendedSemester: 5, offeringSeasons: 6, prerequisites: 7 },
    cells: [data.code, data.name, data.creditHours, data.type, majorString, '', seasonString, data.prerequisites || ''],
  };

  const { errors } = parseRow(mockRow);
  return { errors: errors.map(e => e.message), prerequisites: data.prerequisites || [] };
}
```

### Usage examples

Request body for `POST /api/terms`:

```json
{
  "academicYear": "2026-2027",
  "season": "Winter",
  "termStart": "2026-09-12",
  "termEnd": "2027-01-28",
  "teachingStart": "2026-09-19",
  "teachingEnd": "2027-01-07",
  "advisingDeadline": "2026-12-31T23:59",
  "swapDeadline": "2026-12-15T23:59"
}
```

Example request body for `POST /api/courses` (prerequisites may be course codes or ids):

```json
{
  "code": "CSEN 301",
  "name": "Data Structures and Algorithms",
  "creditHours": 6,
  "lectureHours": 2,
  "tutorialHours": 2,
  "labHours": 2,
  "type": "core",
  "majors": [
    { "major": "CS", "recommendedSemester": 3 },
    { "major": "DMET", "recommendedSemester": 3 }
  ],
  "offeringSeasons": ["Winter"],
  "prerequisites": ["CSEN 102", "CSEN 202"]
}
```

Blocking a route after a term deadline (`backend/src/middleware/deadline.js`):

```js
const { requireBeforeDeadline } = require('../middleware/deadline');

// Stops working once the advising deadline of the term has passed.
router.put('/me', protect, requireBeforeDeadline('advisingDeadline'), saveMyPreferences);

// Stops working once the whole-schedule-swap deadline has passed.
router.post('/', protect, requireBeforeDeadline('swapDeadline'), createSwapRequest);
```

The term is read from `body.term`, `params.termId` or `query.term` and falls back to the current term. The handler can use it as `req.term`.

Getting the current term and validating a course:

```js
const { getCurrentTerm } = require('../services/termService');
const term = await getCurrentTerm(); // the running term, or the next one during a break

const { validateCourse } = require('../services/courseValidator');
const { errors, prerequisites } = await validateCourse(data, existingCourseId);
if (errors.length) throw new HttpError(400, errors.join(', '));
data.prerequisites = prerequisites; // prerequisite ids, ready to save
```

Sending a notification or an email from any feature (never throws, so it cannot break the calling action):

```js
// in-app notification with a link to the related record
await notify(userId, 'EVENT_KEY', payload, { related });

// advisor emails (Req 13), sent after advisor.save()
await notify(advisor._id, 'ADVISOR_ADDED');
await notify(advisor._id, 'ADVISOR_REMOVED');
```

Course CSV sample (see [Importing courses from CSV](#importing-courses-from-csv) for the rules):

```csv
code,name,creditHours,type,major,recommendedSemester,offeringSeasons,prerequisites
CSEN 301,Data Structures and Algorithms,4,core,CS,3,Winter|Spring,
CSEN 401,Computer Programming Lab,3,core,CS|DMET,4,Spring,CSEN 301
```

---

## Installation

Requirements: Node.js, npm, and a local MongoDB instance (MongoDB Compass is useful for inspecting the data).

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/el-team-el-khateer.git
cd el-team-el-khateer
git checkout main
```

Always use the `main` branch to run the project. It holds the final version after each sprint. The `develop` branch is the team's working branch between sprints and may be unfinished or broken.

**Backend**

```bash
cd backend
npm install
```

Create a `.env` file directly inside `backend/` (copy `.env.example`). Without this file the backend crashes on start. The settings are:

| Variable | Purpose |
|---|---|
| `PORT`, `CLIENT_URL` | Backend port (default `5000`) and the frontend address (`http://localhost:5173`) |
| `MONGO_URI` | MongoDB connection string, for example `mongodb://127.0.0.1:27017/guc_advising` |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Secret used to sign login tokens, and how long they last. Use a long random value, for example `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`. Changing it logs everyone out. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Sends real emails (OTP codes, advisor emails, notification emails). `SMTP_PORT` 465 uses SSL and 587 uses STARTTLS (override with `SMTP_SECURE`). If `SMTP_HOST`, `SMTP_USER` or `SMTP_PASS` is missing, emails are only printed in the server terminal as `[EMAIL STUB]` lines. |
| `MAIL_REDIRECT_STUDENT_TO`, `MAIL_REDIRECT_STAFF_TO` | Optional, for development: send every email meant for a `@student.guc.edu.eg` address, or for any other address, to one test inbox. `MAIL_REDIRECT_TO` is an optional catch-all. Remove them to email the real recipients. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Calendar sync (Req 116). The redirect URI is `http://localhost:5000/api/calendar/google/callback` |
| `GROQ_API_KEY`, `GROQ_MODEL` | SchedulePal. Without a key SchedulePal answers 503 and the rest of the app keeps working. `GROQ_MODEL` is optional (default `openai/gpt-oss-120b`). Optional `SCHEDULEPAL_LIMIT_PER_HOUR` (default 10) caps requests per student. |
| `UNIVERSITY_TIMEZONE` | Timezone for deadlines and reminders (`Africa/Cairo`) |

`.env` is ignored by git. Never put real secrets in `.env.example`.

**Frontend**

```bash
cd frontend
npm install
```

Once started, the frontend is available at http://localhost:5173.

**Windows note:** if PowerShell says running scripts is disabled when you use `npm`, either use `npm.cmd` instead (for example `npm.cmd install`) or allow scripts for your user once with `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

If the backend reports that its port is already in use (default `5000`), an old backend process is still running. Stop it and start again.

If the app shows "Invalid or expired token", log out and log in again to replace the old token stored in the browser.

### Seed data and test accounts

From the `backend` folder, with MongoDB running:

```bash
npm run seed:all
```

`seed:all` runs these seed scripts in order, each in its own Node.js process: users, courses, terms, offerings, schedules (normal and advising), academic history, wallets, notifications and graduation plans. It resets the seeded users and data in the database named in `MONGO_URI`, so do not run it against data you want to keep.

Individual scripts:

```bash
npm run seed                          # users
npm run seed:courses                  # 76 courses: all CS and DMET courses plus 10 electives
node src/seed/seedTerms.js            # 5 terms: three finished, the current one and the next
npm run seed:schedules                # normal and advising schedules
npm run seed:preferences              # scheduling preferences
npm run seed:wallet                   # wallets and transactions
node src/seed/seedNotifications.js    # sample notifications (run after seedUsers.js; wipes only notifications)
node src/seed/seedAdvisorEmails.js    # demo of the advisor emails, changes no data
```

The academic history seed creates 399 records for the ten advising students (`64-10001` to `64-10010`), including failed courses, unattended courses, first and second makeups and a Summer retake. The schedule seed gives the advising students every state: four are **Processed**, three **Ready for Student Review** and three **Draft**.

**Test accounts** (password for all: `Password123!`)

| Account | Role |
|---|---|
| `admin@guc.edu.eg` | Administrator |
| `coordinator@guc.edu.eg` | Coordinator |
| `meriam.khalifa@guc.edu.eg`, `hadwa.hassan@guc.edu.eg`, `karim.abdel-aziz@guc.edu.eg`, `nada.abdelfattah@guc.edu.eg`, `noha.hamid@guc.edu.eg` | Advisors |
| `omar.hassan@student.guc.edu.eg` (64-10001) | Advising student, Processed schedule, probation (GPA 3.9). Failed CSEN 202 and DE 202, has an unattended SM 101. |
| `sara.mostafa@student.guc.edu.eg` (64-10002), `nour.khaled@student.guc.edu.eg` (64-10004), `karim.fathy@student.guc.edu.eg` (64-10008) | Advising students with a schedule Ready for Student Review |
| `youssef.adel@student.guc.edu.eg` (64-10003), `ahmed.tarek@student.guc.edu.eg` (64-10006), `ziad.nabil@student.guc.edu.eg` (64-10010, inactive account) | Advising students with a Draft schedule |
| `mariam.samir@student.guc.edu.eg` (64-10005), `hana.ibrahim@student.guc.edu.eg` (64-10007), `laila.magdy@student.guc.edu.eg` (64-10009) | Advising students with a Processed schedule (Hana is on probation) |
| `dina.ashraf@student.guc.edu.eg` | Normal student (blocked from advising-only pages) |

Probation means a GPA of 3.70 or above, so Omar Hassan (3.9), Youssef Adel (3.75) and Hana Ibrahim (3.8) cannot receive extra hours. For a second-makeup example, open student `64-10004`, year 2024-2025.

Emails are sent for real when the `SMTP_*` settings are in `backend/.env`. If they are missing, or the seed scripts run without them, the emails appear as `[EMAIL STUB]` lines in the terminal instead. With a `MAIL_REDIRECT_*` setting, they arrive in that test inbox, not at the seeded addresses.

---

## API Reference

All routes except the password reset routes require `Authorization: Bearer <token>`.

| Method | Route | Roles | Purpose |
|---|---|---|---|
| POST | `/api/auth/forgot-password` | Public | Send a 6-digit OTP |
| POST | `/api/auth/reset-password` | Public | Reset the password with the OTP |
| GET | `/api/notifications` | All | List own notifications (`?unread=true`, `?page`, `?limit`) |
| GET | `/api/notifications/unread-count` | All | Unread count for the bell |
| PATCH | `/api/notifications/:id/read` | All | Mark one as read |
| PATCH | `/api/notifications/read-all` | All | Mark all as read |
| GET | `/api/profile` | All | Own profile |
| POST | `/api/advisors` | Coordinator | Add an advisor to the advising system |
| DELETE | `/api/advisors/:email` | Coordinator | Remove an advisor from the advising system |
| PUT | `/api/advisors/assignments/:studentId` | Coordinator | Assign or reassign an advisor |
| GET | `/api/advisors/me` | Advising student | Own advisor |
| GET | `/api/students` | Coordinator, administrator | Students list (search and filters) |
| GET | `/api/advising-students` | Advisor | Advising students (`?search`, major filter) |
| GET | `/api/terms` | All | List terms, newest first |
| GET | `/api/terms/current` | All | Current term with `advisingDeadlinePassed` and `swapDeadlinePassed` |
| GET | `/api/terms/:id` | All | One term |
| POST | `/api/terms` | Administrator | Create a term |
| PUT | `/api/terms/:id` | Administrator | Update a term |
| GET | `/api/courses` | All | List courses (`search`, `type`, `major`, `semester`, `season`) |
| GET | `/api/courses/:id` | All | One course with prerequisites |
| POST | `/api/courses` | Administrator | Create a course |
| PUT | `/api/courses/:id` | Administrator | Update a course |
| DELETE | `/api/courses/:id` | Administrator | Delete a course |
| GET | `/api/wallet` | Advising student | Wallet balance and transactions |
| GET | `/api/preferences/me` | Advising student | Own scheduling preferences |
| PUT | `/api/preferences/me` | Advising student | Save preferences (before the advising deadline) |
| GET | `/api/preferences/student/:studentId` | Advisor, coordinator | View an advising student's preferences |
| GET | `/api/history/:studentId` | Student, advisor, coordinator | Academic history |
| GET | `/api/history/:studentId/mandatory-candidates` | Advisor, coordinator | Failed and unattended courses |
| GET | `/api/history/:studentId/transcript-pdf?academicYear=2025-2026` | Student, advisor, coordinator | Transcript PDF |
| GET | `/api/transcript/:studentId?academicYear=2025-2026` | Student, advisor, coordinator | Transcript. `academicYear` is optional and defaults to the latest attended year. |

`:studentId` in the history and transcript routes is the GUC ID, for example `64-10001`.

The offering, template, group assignment and schedule routes are defined in `backend/src/routes/`.

### Sprint 2 routes

Every route needs a token, and each route file applies its own role guard, so a role that is not listed gets 403. `:scheduleId` is the schedule's id, `:id` a request or record id, and `:studentId` a user id unless the route says it takes a GUC ID.

| Prefix | Main routes | Used by | Reqs |
|---|---|---|---|
| `/api/advising-info` | `GET /:studentId`, `GET` and `PUT /:studentId/bachelor-project`, `GET /schedule/:scheduleId/credit-hours` | Advisor, coordinator, administrator | 59, 60, 73 |
| `/api/advising-schedules` | `POST /`, `GET /student/:studentId` | Advisor, coordinator | 62 |
| `/api/mandatory-courses` | `GET` and `PUT /:scheduleId` | Advisor, coordinator | 63 |
| `/api/mandatory-removals` | `POST /`, `GET /`, `GET /:id`, `PATCH /:id/decision`, `GET /schedule/:scheduleId` | Advisor (request), coordinator (decide) | 64 to 69 |
| `/api/eligible-courses` | `GET /:scheduleId` | Advisor, coordinator | 70 |
| `/api/draft-courses` | `GET /:scheduleId`, `POST /:scheduleId/courses`, `DELETE /:scheduleId/courses/:courseId`, `PUT /:scheduleId/save` | Advisor, coordinator | 71, 72, 74 |
| `/api/schedule-slots` | `GET /:scheduleId`, `PUT /:scheduleId/courses/:courseId` | Advisor, coordinator | 75, 76 |
| `/api/slot-edit` | `PATCH /:scheduleId/courses/:courseId`, `DELETE /:scheduleId/courses/:courseId/slots/:slotId` | Advisor, coordinator | 77, 78 |
| `/api/schedule-validation` | `GET /:scheduleId` | Advisor, coordinator | 79 |
| `/api/schedule-lifecycle` | `GET /:scheduleId`, `POST /:scheduleId/ready`, `/process`, `/reopen` (body `{ "reason": "..." }`) | Advisor, coordinator | 80, 81, 82 |
| `/api/extra-hours` | `GET /student/:studentId/options`, `POST /`, `PATCH /:id/withdraw` | Advisor | 83, 96 |
| `/api/extra-hours-review` | `GET /`, `GET /:id`, `PATCH /:id/decision` | Coordinator | 84 to 87 |
| `/api/extra-hours-student` | `GET /mine`, `GET /mine/settlements`, `GET /:id`, `PATCH /:id/settlement-option`, `POST /:id/defer` | Advising student (staff read-only views) | 88, 90, 92, 95, 97 |
| `/api/extra-hours-payments` | `POST /:requestId/wallet`, `POST /:requestId/gateway`, `POST /:requestId/gateway/retry`, `GET /:requestId/receipt` | Advising student | 91, 93, 94 |
| `/api/financial-records` | `GET /`, `GET /export` | Coordinator, administrator | 98 to 100, 127 |
| `/api/financial-record-details` | `GET /:id` | Coordinator, administrator | 101 |
| `/api/financial-reversals` | `POST /:requestId/cancel-request`, `/refund`, `/cancel`, `GET /:requestId/history` | Coordinator, administrator | 102 |
| `/api/graduation-plans` | `GET /mine`, `POST /`, `PUT /:id`, `DELETE /:id`, `GET /student/:studentId/context` | Advisor, advising student | 103 to 106, 114 |
| `/api/graduation-plan-submit` | `POST /:id` | Advisor | 107 |
| `/api/graduation-plan-review` | `GET /`, `GET /:id`, `PATCH /:id/decision` | Advisor, coordinator | 110 to 113 |
| `/api/exit-exams` | `POST /`, `GET /mine`, `GET /student/:studentId/options` | Advisor, advising student | 108, 115 |
| `/api/exit-exam-decisions` | `GET /`, `PATCH /:id/decision` | Coordinator | 109 |
| `/api/swaps` | `POST /`, `GET /open`, `GET /me`, `PATCH /:id/withdraw`, `PATCH /:id/complete` | Normal student | 35 to 39 |
| `/api/slot-change-requests` | `GET /eligible`, `POST /`, `GET /me`, `PATCH /:id/withdraw` | Advising student | 40 to 42 |
| `/api/slot-change-review` | `GET /` | Advisor, coordinator | 43 to 46 |
| `/api/slot-change-decisions` | `GET /:id`, `PATCH /:id/decision` | Advisor, coordinator | 47, 48 |
| `/api/calendar` | `GET /status`, `GET /google/connect`, `GET /google/callback`, `POST /google/sync`, `/remove`, `/disconnect` | Students | 116 |
| `/api/reminders` | `GET /preview`, `POST /run` | Coordinator | 121 |
| `/api/dashboard` | `GET /pending-work` | Coordinator | 122 |
| `/api/schedule-history` | `GET /`, `GET /export`, `GET /student/:studentId` (`?search`, `action`, `dateFrom`, `dateTo`) | Coordinator, administrator | 123 to 126 |

### Routes of the five extra features

| Prefix | Main routes | Used by | Feature |
|---|---|---|---|
| `/api/schedulepal` | `POST /parse` (body `{ text }`, returns the proposed preferences and what was not applied, saves nothing) | Advising student, before the advising deadline | SchedulePal |
| `/api/advisors/office-hours` | `POST /slots`, `GET /slots/mine`, `PATCH /slots/:id/cancel` (body `{ reason }`), `PATCH /slots/:id/outcome` (body `{ outcome, privateNotes, studentSummary }`) | Advisor | Office hours |
| `/api/advisors/office-hours` | `GET /available`, `POST /slots/:id/book` (body `{ topic, note }`), `GET /my-meetings`, `PATCH /slots/:id/cancel-booking` | Advising student | Office hours |
| `/api/advisors/office-hours` | `GET /overview`, `GET /overview/meetings?advisor=<email>` | Coordinator | Office hours |
| `/api/swaps` | `GET /chains` (loops of 3 to 4 that include my request), `POST /chains` (confirm one, all or nothing) | Normal student | Chain swaps |
| `/api/quizzes` | `GET /me` | Student | Quiz calendar |
| `/api/quizzes` | `GET /courses`, `GET /` (`?term`, `course`), `POST /`, `PUT /:id`, `PATCH /:id/cancel` (body `{ reason }`) | Coordinator | Quiz calendar |
| `/api/quiz-clashes` | `GET /me`, `POST /` (body `{ quizIds: [a, b], message }`) | Student | Quiz clash response |
| `/api/quiz-clashes` | `GET /` (`?status=open` or `resolved`), `PATCH /:id/decision` (makeup, or no change with a reason) | Coordinator | Quiz clash response |

---

## Tests

There is no automated test suite. The team checked Sprint 2 with HTTP scripts and the manual steps below. The extra-hours script and its notes are in [`docs/extra-hours-tests`](docs/extra-hours-tests).

### Sprint 2 manual checks

Seed the data first (`npm run seed:all`) and log in with the [test accounts](#seed-data-and-test-accounts).

- **Schedule lifecycle (Reqs 80 to 82):** as the coordinator open Students, then a student, then **Open schedule builder**. Use the Schedule actions panel: Mark Ready is disabled while the validation panel lists issues; Process is disabled while any slot-change, extra-hours, removal or payment choice is unresolved; Reopen needs a reason. After each step check the student's view (a draft is hidden) and **Schedule history**.
- **Schedule history (Req 123):** the global page and the per-student panel on Student Details show student ID, action, version, staff name, email and role, date and time, and the reopening reason.
- **Probation (Req 83):** as an advisor request extra hours for Omar Hassan, Youssef Adel or Hana Ibrahim. It must be refused.
- **Mandatory courses (Req 63):** the checkboxes are disabled when the schedule is not a draft, when the course is not offered this season, or when no hours are left. The Note column names the reason.
- **Calendar sync (Req 116):** needs the Google settings, and a student whose schedule is processed.
- **SchedulePal:** follow [`docs/SchedulePal_Testing.md`](docs/SchedulePal_Testing.md). As `ahmed.tarek@student.guc.edu.eg` send `no 8am classes, Saturdays and Thursdays off, group 4`; the card must show avoided time 08:15 to 09:45, days off Saturday and Thursday, and group 4. As `dina.ashraf@student.guc.edu.eg` (normal student) the route must be refused.
- **Office hours:** as `meriam.khalifa@guc.edu.eg` publish a slot, as Ahmed Tarek book it from **My meetings**, then as Meriam record the outcome and check the summary appears for Ahmed. The coordinator sees the meeting under **Advising overview**.
- **Chain swaps:** as normal students whose requests form a loop of three or four, confirm the chain and check that every student's schedule changed and each got a notification.
- **Quiz calendar and clash:** as `coordinator@guc.edu.eg` add two quizzes for courses one student shares, at overlapping times; as that student report the clash; as the coordinator answer it under **Quiz clashes**, then check that every student taking both courses has a notification and the calendar shows the makeup.

Tests are run against a local MongoDB database, through the browser and through API requests.

### API checks for the Students list (Reqs 6, 7, 8)

Replace `$TOKEN` with the token of the account you log in with, and use your backend URL (port 5000 by default).

```bash
# No token: expect 401
curl http://localhost:5000/api/students

# Advisor token: expect 403 (only coordinators and administrators may view the list)
curl -H "Authorization: Bearer $TOKEN" http://localhost:5000/api/students

# Coordinator token: expect 200 with the full list
curl -H "Authorization: Bearer $TOKEN" http://localhost:5000/api/students

# Coordinator token, search for "omar": expect only matching students
curl -H "Authorization: Bearer $TOKEN" "http://localhost:5000/api/students?search=omar"
```

Browser checks that passed: all seeded students appear with the statuses and blocking steps defined by the seed script, search by ID, partial name (any letter case) and email, the empty-result message, all eight filters alone and combined with search, and the Clear filters button.

### Terms and course catalogue (Reqs 16–21)

| Test | Expected result |
|---|---|
| Create a term with valid dates | 201, term is saved |
| Create a term with the same year and season again | 409, "Winter 2026-2027 already exists" |
| Create a term with a deadline after the term end | 400, "Schedule-swap deadline must fall inside the term dates" |
| Create or update a term as a coordinator | 403, "You are not allowed to do this" |
| Call a guarded route for a term whose deadline has passed | 403, "The advising deadline for Spring 2025-2026 has passed" |
| Create a course with an existing code | 400, "A course with code CSEN 301 already exists" |
| Create a course with credit hours 0 | 400, "Credit hours must be a positive number" |
| Create a course with a prerequisite that does not exist | 400, "Prerequisite does not exist in the catalogue: FAKE 123" |
| Make two courses require each other | 400, prerequisites would create a loop |
| Delete a course that is a prerequisite of another | 409, lists the courses that need it |
| Filter the catalogue by type Elective | 10 courses |

### Academic history and transcript (Reqs 54–56, 61)

| Test | Expected result |
|---|---|
| Open `/academic-history?studentId=64-10001` as `hadwa.hassan@guc.edu.eg` | History for Omar Hassan with failed CSEN 202 and DE 202 |
| Open the same page as `dina.ashraf@student.guc.edu.eg` (normal student) | 403 |
| Open an unknown student ID | 404 |
| Open the 2024-2025 transcript of `64-10004` | Second-makeup example, final grade taken from the second makeup |
| Click Download Transcript PDF | PDF with one table per season |

### Course CSV import (Req 128)

Upload the sample from [Importing courses from CSV](#importing-courses-from-csv), then change one value per row (for example `type` to `mandatory`, `major` to `CSEN`, or a season to `Fall`). Each change should produce its own row-level error message. Uploading the same valid file twice should report the courses as updated the second time.

---

## How to Use

1. Install and start the project as described in [Installation](#installation), then run `npm run seed:all` so the database has users, courses, terms, offerings, schedules, history, wallets, notifications and graduation plans.
2. Open the frontend in your browser and log in with one of the test accounts (password `Password123!`).
3. Follow the steps for your role.

**Coordinator** (`coordinator@guc.edu.eg`)
- Open **Students** to see every student with a workflow status. Search by ID, name or email, apply filters, and click a row to open the student's details, or use **View schedule** to see the student's weekly schedule in a pop-up.
- Open **Advisors** to add an advisor by GUC email, remove one, or assign and reassign a student's advisor. The History panel shows every change.
- Open **Templates** to build a standard schedule for a term, major and semester, then use the **Assign students** tab to assign normal students to it.
- Open **Academic history** and type a student ID to see their history, transcript and mandatory-course candidates.

**Advisor** (`meriam.khalifa@guc.edu.eg`, `hadwa.hassan@guc.edu.eg`)
- View your advising students, open a student's details, and read their scheduling preferences and mandatory-course candidates.
- Open **Notifications** for assignment messages.

**Administrator**
- Open **Users** to see every account with its role and status, and activate or deactivate accounts.
- Open **Academic terms** to create terms with deadlines and **Course catalogue** to add, edit, search and delete courses.
- Manage course offerings and slots, and publish or unpublish them.
- Import many courses at once from a CSV file (see below).

**Advising student** (`omar.hassan@student.guc.edu.eg`)
- Open **My advisor**, **Wallet**, **Preferences** (before the advising deadline), **Notifications**, **Academic history** and **Transcript** (choose a year, then download the PDF).
- Open **My schedule** to see your weekly schedule once it is ready for review or processed.

**Normal student** (`dina.ashraf@student.guc.edu.eg`)
- Open **My schedule** for your weekly schedule, **Registered courses** for your courses, credit hours and course details, and **Swap groups** to look for eligible groups. Download or print the processed schedule from the schedule page.

**Sprint 2 workflows**

- **Build and process a schedule (advisor or coordinator):** open a student's details and click **Open schedule builder**. Select mandatory courses, add eligible courses, assign lecture, tutorial and lab slots, and fix anything the validation panel lists. Then **Mark Ready for Student Review**, and once nothing is pending, **Process schedule**. A processed schedule can be **reopened with a reason**.
- **Extra hours (advisor, coordinator, student):** the advisor requests extra hours from the student's page; the coordinator opens **Extra hours → Extra-hours requests**, checks the eligibility and itemized cost, and approves or rejects; the student opens **Extra hours and wallet → My extra hours** and pays by wallet or the sandbox gateway, or adds the amount to the next installment. Coordinators and administrators find every charge under **Financial records**.
- **Slot change (advising student):** while the schedule is Ready for Student Review, open **Slot changes → Request slot change**. An advisor or coordinator compares alternatives under **Requests → Slot-change requests** and decides.
- **Swap (normal student):** open **Swaps** (Swap groups, Open swaps, My swaps) to post a request, complete an eligible one or withdraw yours.
- **Graduation plan and exit exam (advisor, coordinator, student):** the advisor builds and submits a plan from a student's details, the coordinator accepts or rejects it, and the student sees it under **Graduation**.
- **Monitor (coordinator):** **Pending work** shows every student's workflow status and open requests, and **Scheduling → Schedule history** shows every processing and reopening.
- **Calendar sync (student):** under **Schedule → Calendar sync**, connect your Google account once your schedule is processed.

**Workflows of the five extra features**

- **SchedulePal (advising student):** open **Scheduling preferences**, type your wishes (for example `no 8am classes, Saturdays off`), press Enter, adjust the ranked cards and click **Save preferences**. The advisor sees them, with your own words, on your student details.
- **Office hours (advisor, advising student, coordinator):** the advisor opens **Office hours** and publishes slots; the student opens **My meetings**, books a slot and later reads the summary; the coordinator checks every advisor's meetings under **Advising overview**.
- **Chain swaps (normal student):** post a swap request on **Swaps**. When a loop of three or four students fits, it appears under **Chain swaps**; confirm it and everyone in the loop moves together.
- **Quiz calendar (coordinator, student):** the coordinator adds a quiz under **Quizzes**; students see it under **Schedule → Quiz calendar**.
- **Quiz clash response (student, coordinator):** a student reports two overlapping quizzes from the quiz calendar; the coordinator answers once under **Requests → Quiz clashes**, with a makeup or a "no change" reason, and every affected student is notified.

**Forgot your password?** Use the forgot-password page. The 6-digit code is emailed to your GUC address (or to the test inbox while a `MAIL_REDIRECT_*` setting is on) and is valid for 10 minutes. Without SMTP settings it appears in the server terminal as an `[EMAIL STUB]` line.

### Importing courses from CSV

The Administrator uploads a CSV file to create or update courses (Req 128). Columns are read in this order, and the first row is the header:

```csv
code,name,creditHours,type,major,recommendedSemester,offeringSeasons,prerequisites
CSEN 301,Data Structures and Algorithms,4,core,CS,3,Winter|Spring,
CSEN 401,Computer Programming Lab,3,core,CS|DMET,4,Spring,CSEN 301
MATH 203,Linear Algebra,3,core,ALL,3,all,
CSEN 501,Database Systems,4,core,CS,5,Winter,CSEN 301|CSEN 401
CSEN 701,Machine Learning,4,elective,CS|DMET,CS:7|DMET:8,Summer,CSEN 501
HUMA 101,Academic Writing,2,huma,ALL,1,Winter|Spring|Summer,
```

| Column | Rules |
|---|---|
| `code` | Letters plus 3 or 4 digits. The space is optional (`CSEN301` is stored as `CSEN 301`). Must be unique within the file. |
| `name` | Required. |
| `creditHours` | Whole number, at least 1. |
| `type` | `core`, `elective` or `huma`. |
| `major` | `CS`, `DMET`, or `ALL` / `BOTH` / `MET` for both. |
| `recommendedSemester` | One number (1 to 10) applied to every listed major, or one value per major such as `CS:7\|DMET:8`. |
| `offeringSeasons` | `Winter`, `Spring`, `Summer`, or `all`. |
| `prerequisites` | Course codes. Empty, `none`, `-` or `n/a` for no prerequisites. A course cannot be its own prerequisite. |
| Optional | `faculty`, `lectureHours`, `tutorialHours`, `labHours`. |

- Separate several values inside one cell with `|` (also accepted: `/`). Do not use `,` inside a cell.
- Every row must have the same number of cells as the header, so keep the trailing comma when `prerequisites` is empty.
- Header names are matched loosely, for example `credits`, `semester` and `season` are accepted as aliases.
- Uploading a code that already exists updates that course.

---

## Contribute

Contributions are welcome. To add a feature or fix a bug:

1. Start from the latest `main` (the final version of the last sprint) and create a branch named `feature/<short-description>`.
2. Make small commits with descriptive messages and follow the [Code Style](#code-style).
3. Pull the latest changes again before you push, and resolve any conflicts locally.
4. Open a pull request and describe what changed and how you tested it. The team merges accepted work into `develop` first, and `develop` is merged into `main` at the end of each sprint.

### Git workflow

- `main` holds the final, working version after each sprint. Anyone who wants to use or review the project clones or pulls `main`. Nobody commits to `main` directly.
- `develop` is the team's working branch. We use it to integrate new work during and between sprints, and it is merged into `main` once at the end of each sprint.
- Other branches: `feature/*` for each task, plus `chore/seed-all`, `reports` and `ai-chatlogs`.
- Each member works on their own feature branch, opens a pull request into `develop`, and pulls `develop` before pushing.
- Every member keeps at least three commits per sprint, with descriptive messages.
- AI chat logs for each member are stored on the `ai-chatlogs` branch.
- Create a local copy of an existing remote branch with `git fetch origin` then `git checkout <branch>` instead of `git branch <name>`, which copies the current branch and carries its whole history.

---

## Credits

Built by Team El Khateer for CSEN 703 — Advanced Computer Lab.

| Member | GitHub | Area |
|---|---|---|
| M1 (Scrum master) | [jjanahassan](https://github.com/jjanahassan) | Project setup, authentication, repository and branch workflow, team coordination |
| M2 | [alighanim20](https://github.com/alighanim20) | Password reset by OTP (Req 2), notifications (Req 5), advisor emails (Req 13) |
| M3 | [jolie-fouad](https://github.com/jolie-fouad) | Profile (Req 4), add and remove advisor (Reqs 11, 12), assign and reassign advisor (Req 14), my advisor (Req 15) |
| M4 | [Habibaaomarr](https://github.com/Habibaaomarr) | Students list, search, filters and details link (Reqs 6, 7, 8, 9), workflow status calculation |
| M5 | [yayagamdalelghaya](https://github.com/yayagamdalelghaya) | Advising students list (`GET /api/advising-students`), Student Details integration, advisor student selection, seed orchestration (`seed:all`) |
| M6 | [Mahmoud-Hameed](https://github.com/Mahmoud-Hameed) | Academic terms (Reqs 16, 17), course catalogue (Reqs 18, 19, 20, 21) |
| M7 | [aly005](https://github.com/aly005) | Course offerings (Reqs 22, 23, 25, 26, 27), CSV course import (Req 128) |
| M8 | [janaahmedibrahim15](https://github.com/janaahmedibrahim15) | Scheduling preferences (Reqs 57, 58), wallet (Req 89), standard templates (Reqs 28, 29), group assignment (Req 30) |
| M9 | [JoannaAprahamian](https://github.com/JoannaAprahamian) | Weekly schedule view, registered courses and credit hours, course details, whole-schedule swap eligibility, schedule download and print, schedule seed data |
| M10 | [laraahmeddd](https://github.com/laraahmeddd) | Academic history (Req 54), transcript (Req 55), transcript PDF (Req 56), mandatory-course candidates (Req 61) |

**Documentation and tools used for help**

- Express: https://expressjs.com
- React: https://react.dev
- Mongoose: https://mongoosejs.com
- MongoDB: https://www.mongodb.com/docs
- `csv-parse`: https://csv.js.org/parse/
- `pdfkit`: https://pdfkit.org
- `node-cron`: https://github.com/node-cron/node-cron
- AI assistants were used for debugging and drafting. Each member's chat log is stored on the `ai-chatlogs` branch.

---

## License

This project is released under the [MIT License](LICENSE).

The project depends on third-party software that keeps its own license:

| Software | License |
|---|---|
| Node.js | MIT |
| Express.js | MIT |
| React | MIT |
| Mongoose | MIT |
| `csv-parse` | MIT |
| `pdfkit` | MIT |
| `node-cron` | ISC |
| MongoDB Community Server | SSPL 1.0 |
