// Owner: M1. One entry per page. 'roles' decides who sees the menu item AND who can open the route.
// role values: 'student' | 'advisor' | 'coordinator' | 'administrator'
// (Student-type specific pages, e.g. advising-only, are also guarded inside the page with user.studentType.)
// It only affects students: advisors, coordinators and administrators are not filtered by it.
// Rule: requirement actor "Normal Student" only -> ['normal']; "Advising Student" only -> ['advising']; both -> leave it out.
//
// Sidebar: items sit under small section labels (navGroups below). `group` is a key of navGroups, or a map from
// role to key when the same page belongs in a different section for different roles. No group = a plain link
// at the top.
//
// Pages that used to be separate sidebar entries / tab bars are now ONE page with stacked sections where they belong
// together (My schedule + Registered courses, Calendar sync is a button on My schedule, Advising, Slot changes).
// `wrap: 'Title'` shows a page inside the standard titled section so every page has the same frame.
// The old paths still work: see `legacyRedirects` at the bottom.
//
// Sidebar order per role is the order of first appearance below. Every section keeps its label, so a page never
// looks like it belongs to the section above it. `last: true` pins a plain link to the bottom of the sidebar.
export const navGroups = {
  schedule: { label: 'Schedule' },
  people: { label: 'People' },
  requests: { label: 'Requests' },
  scheduling: { label: 'Scheduling' },
  catalogue: { label: 'Catalogue' },
  record: { label: 'My record' },
  finance: { label: 'Finance' },
};

export const navItems = [
  // Profile lives in the top bar (the user chip). It is also where everyone lands after login.
  { label: 'Profile', path: '/profile', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Profile', hidden: true },

  // The coordinator's work queue.
  { label: 'Pending work', path: '/pending-work', roles: ['coordinator'], page: 'PendingWork' },

  // --- Student: schedule ---
  { label: 'My schedule', path: '/schedule', roles: ['student'], page: 'MySchedule', group: 'schedule' },
  { label: 'Scheduling preferences', path: '/preferences', roles: ['student'], studentTypes: ['advising'], page: 'Preferences', group: 'schedule', wrap: 'Scheduling preferences' },
  { label: 'Swaps', path: '/swaps', roles: ['student'], studentTypes: ['normal'], page: 'Swaps', group: 'schedule' },
  { label: 'Quiz calendar', path: '/quiz-calendar', roles: ['student'], page: 'QuizCalendar', group: 'schedule' }, // Sprint 3 (Reem)
  { label: 'Calendar sync', path: '/calendar-sync', roles: ['student'], page: 'CalendarSync', hidden: true }, // opened from a button on My schedule
  { label: 'Advising', path: '/advising', roles: ['student'], studentTypes: ['advising'], page: 'Advising' }, // meetings with the advisor; the advisor's contact card is on Profile

  // --- Staff: people ---
  { label: 'Users', path: '/users', roles: ['administrator'], page: 'Users', group: 'people' },
  { label: 'Students', path: '/students', roles: ['coordinator', 'administrator'], page: 'Students', group: 'people' },
  { label: 'Advising students', path: '/advising-students', roles: ['advisor'], page: 'AdvisingStudents', group: 'people' },
  { label: 'Advisors', path: '/advisors', roles: ['coordinator'], page: 'Advisors', group: 'people' },
  { label: 'Office hours', path: '/office-hours', roles: ['advisor'], page: 'AdvisorOfficeHours', group: 'people' }, // Sprint 3 (M3)
  { label: 'Advising overview', path: '/advising-overview', roles: ['coordinator'], page: 'AdvisingOverview', group: 'people' },
  { label: 'Student details', path: '/students/:id', roles: ['advisor', 'coordinator', 'administrator'], page: 'StudentDetails', hidden: true },
  { label: 'Student transcript', path: '/student-transcript', roles: ['advisor', 'coordinator'], page: 'Transcript', hidden: true },

  // --- Requests (student: the ones I send or receive; staff: the ones I review) ---
  { label: 'Slot changes', path: '/slot-changes', roles: ['student'], studentTypes: ['advising'], page: 'SlotChanges', group: 'requests' },
  { label: 'Extra hours', path: '/my-extra-hours', roles: ['student'], studentTypes: ['advising'], page: 'MyExtraHours', group: 'requests', wrap: 'Extra hours' },
  { label: 'Exit exam', path: '/my-exit-exam', roles: ['student'], studentTypes: ['advising'], page: 'MyExitExam', group: 'requests', wrap: 'Exit exam' },
  { label: 'Extra-hours requests', path: '/extra-hours-requests', roles: ['advisor', 'coordinator'], page: 'ExtraHoursRequests', group: 'requests' },
  { label: 'Mandatory removals', path: '/mandatory-removals', roles: ['coordinator'], page: 'MandatoryRemovals', group: 'requests' },
  { label: 'Slot-change requests', path: '/slot-change-requests', roles: ['advisor', 'coordinator'], page: 'SlotChangeRequests', group: 'requests' },
  { label: 'Quiz clashes', path: '/quiz-clashes', roles: ['coordinator'], page: 'QuizClashes', group: 'requests' }, // Sprint 3 (Reem)
  { label: 'Exit-exam requests', path: '/exit-exam-requests', roles: ['coordinator'], page: 'ExitExamRequests', group: 'requests', wrap: 'Exit-exam requests' },
  { label: 'Extra-hours details', path: '/extra-hours-requests/:id', roles: ['advisor', 'coordinator'], page: 'ExtraHoursRequestDetails', hidden: true },
  { label: 'Request extra hours', path: '/extra-hours/new/:studentId', roles: ['advisor'], page: 'ExtraHoursRequest', hidden: true },
  { label: 'Removal details', path: '/mandatory-removals/:id', roles: ['coordinator'], page: 'MandatoryRemovalDetails', hidden: true },
  { label: 'Slot-change details', path: '/slot-change-requests/:id', roles: ['advisor', 'coordinator'], page: 'SlotChangeDetails', hidden: true },
  { label: 'Exit-exam request', path: '/exit-exam-request/:studentId', roles: ['advisor'], page: 'ExitExamRequest', hidden: true },

  // --- Scheduling (graduation plans are planning work, so they sit here and not under Requests) ---
  { label: 'Schedule templates', path: '/templates', roles: ['coordinator'], page: 'Templates', group: 'scheduling' },
  { label: 'Quizzes', path: '/quizzes', roles: ['coordinator'], page: 'Quizzes', group: 'scheduling' }, // Sprint 3 (Reem)
  { label: 'Schedule history', path: '/schedule-history', roles: ['coordinator', 'administrator'], page: 'ScheduleHistory', group: 'scheduling' },
  { label: 'Graduation plans', path: '/graduation-plans', roles: ['advisor', 'coordinator'], page: 'GraduationPlans', group: 'scheduling', wrap: 'Graduation plans' },
  { label: 'Graduation plan details', path: '/graduation-plans/:id', roles: ['advisor', 'coordinator'], page: 'GraduationPlanDetails', hidden: true },
  { label: 'Graduation plan builder', path: '/graduation-plan-builder/:studentId', roles: ['advisor'], page: 'GraduationPlanBuilder', hidden: true },
  { label: 'Schedule builder', path: '/schedule-builder/:studentId', roles: ['advisor', 'coordinator'], page: 'ScheduleBuilder', hidden: true },

  // --- Administrator: catalogue ---
  { label: 'Academic terms', path: '/terms', roles: ['administrator'], page: 'Terms', group: 'catalogue' },
  { label: 'Course catalogue', path: '/courses', roles: ['administrator'], page: 'Courses', group: 'catalogue' },
  { label: 'Course offerings', path: '/offerings', roles: ['administrator'], page: 'Offerings', group: 'catalogue' },

  // --- Advising student: my record. Advisors and coordinators look a student up on the same page, under People. ---
  { label: 'Academic record', path: '/academic-history', roles: ['student', 'advisor', 'coordinator'], studentTypes: ['advising'], page: 'AcademicHistory', group: { student: 'record', advisor: 'people', coordinator: 'people' }, wrap: 'Academic record' },
  { label: 'Transcript', path: '/transcript', roles: ['student'], studentTypes: ['advising'], page: 'Transcript', group: 'record', wrap: 'Transcript' },
  { label: 'Graduation plan', path: '/my-graduation-plan', roles: ['student'], studentTypes: ['advising'], page: 'MyGraduationPlan', group: 'record', wrap: 'Graduation plan' },
  { label: 'Wallet', path: '/wallet', roles: ['student'], studentTypes: ['advising'], page: 'Wallet', group: 'record', wrap: 'Wallet' },
  { label: 'Pay extra hours', path: '/pay-extra-hours/:requestId', roles: ['student'], studentTypes: ['advising'], page: 'PayExtraHours', hidden: true },

  // --- Finance ---
  { label: 'Financial records', path: '/financial-records', roles: ['coordinator', 'administrator'], page: 'FinancialRecords', group: 'finance' },
  { label: 'Record details', path: '/financial-records/:id', roles: ['coordinator', 'administrator'], page: 'FinancialRecordDetails', hidden: true },

  // Notifications are opened from the bell in the top bar (no sidebar link).
  { label: 'Notifications', path: '/notifications', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Notifications', hidden: true },
];

// Old paths that now live somewhere else. [from, to]
export const legacyRedirects = [
  ['/registered-courses', '/schedule'],
  ['/swap-groups', '/swaps'],
  ['/open-swaps', '/swaps'],
  ['/my-swaps', '/swaps'],
  ['/request-slot-change', '/slot-changes'],
  ['/my-slot-changes', '/slot-changes'],
  ['/my-meetings', '/advising'],
  ['/my-advisor', '/profile'],
  ['/graduation', '/my-graduation-plan'],
];

// The group key an item belongs to for a role, or null for a top-level link.
export function groupKeyFor(item, role) {
  if (!item.group) return null;
  if (typeof item.group === 'string') return item.group;
  return item.group[role] || null;
}
