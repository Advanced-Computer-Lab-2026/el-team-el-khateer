// Owner: M1. One entry per page. 'roles' decides who sees the menu item AND who can open the route.
// role values: 'student' | 'advisor' | 'coordinator' | 'administrator'
// (Student-type specific pages, e.g. advising-only, are also guarded inside the page with user.studentType.)
// Optional studentTypes: ['normal'] or ['advising'] shows the menu item only to that type of student.
// It only affects students: advisors, coordinators and administrators are not filtered by it.
// Rule: requirement actor "Normal Student" only -> ['normal']; "Advising Student" only -> ['advising']; both -> leave it out.
//
// Sidebar grouping. `group` is a key of navGroups below, or a map from role to key when the same page
// belongs in a different place for different roles (e.g. Academic history). No group = a top-level link.
//   - a group with `tabs: true` is ONE sidebar entry for near-identical pages; the pages show a tab bar
//     across the top so the user can move between them.
//   - any other group is a collapsible section of related but different pages.
// A group with a single visible page for the signed-in role is shown as a plain link.
export const navGroups = {
  account: { label: 'Account', icon: 'user' },
  schedule: { label: 'Schedule', icon: 'calendar' },
  swaps: { label: 'Swaps', icon: 'swap', tabs: true },
  advising: { label: 'My advising', icon: 'userCheck' },
  record: { label: 'Academic record', icon: 'clock' },
  slotchanges: { label: 'Slot changes', icon: 'repeat', tabs: true },
  money: { label: 'Extra hours and wallet', icon: 'wallet' },
  studentGraduation: { label: 'Graduation', icon: 'flag' },
  people: { label: 'People', icon: 'users' },
  requests: { label: 'Requests', icon: 'tasks' },
  extrahours: { label: 'Extra hours', icon: 'clock' },
  scheduling: { label: 'Scheduling', icon: 'layout' },
  graduation: { label: 'Graduation', icon: 'flag' },
  catalogue: { label: 'Catalogue', icon: 'book' },
  records: { label: 'Records', icon: 'file' },
};

export const navItems = [
  { label: 'Profile', path: '/profile', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Profile', group: 'account' },
  { label: 'Notifications', path: '/notifications', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Notifications', group: 'account' },

  { label: 'My schedule', path: '/schedule', roles: ['student'], page: 'Schedule', group: 'schedule' },
  { label: 'Registered courses', path: '/registered-courses', roles: ['student'], page: 'RegisteredCourses', group: 'schedule' },
  { label: 'Calendar sync', path: '/calendar-sync', roles: ['student'], page: 'CalendarSync', group: 'schedule' },
  { label: 'Swap groups', path: '/swap-groups', roles: ['student'], studentTypes: ['normal'], page: 'SwapGroups', group: 'swaps' },
  { label: 'Open swaps', path: '/open-swaps', roles: ['student'], studentTypes: ['normal'], page: 'OpenSwaps', group: 'swaps' },
  { label: 'My swaps', path: '/my-swaps', roles: ['student'], studentTypes: ['normal'], page: 'MySwaps', group: 'swaps' },
  { label: 'My advisor', path: '/my-advisor', roles: ['student'], studentTypes: ['advising'], page: 'MyAdvisor', group: 'advising' },
  { label: 'My meetings', path: '/my-meetings', roles: ['student'], studentTypes: ['advising'], page: 'MyMeetings', group: 'advising' }, // Sprint 3 (M3)
  { label: 'Preferences', path: '/preferences', roles: ['student'], studentTypes: ['advising'], page: 'Preferences', group: 'advising' },
  { label: 'Wallet', path: '/wallet', roles: ['student'], studentTypes: ['advising'], page: 'Wallet', group: 'money' },
  { label: 'My extra hours', path: '/my-extra-hours', roles: ['student'], studentTypes: ['advising'], page: 'MyExtraHours', group: 'money' },
  {
    label: 'Academic history',
    path: '/academic-history',
    roles: ['student', 'advisor', 'coordinator'],
    studentTypes: ['advising'],
    page: 'AcademicHistory',
    group: { student: 'record', advisor: 'people', coordinator: 'people' },
  },
  { label: 'Transcript', path: '/transcript', roles: ['student'], studentTypes: ['advising'], page: 'Transcript', group: 'record' },
  { label: 'Student transcript', path: '/student-transcript', roles: ['advisor', 'coordinator'], page: 'Transcript', hidden: true },

  { label: 'Users', path: '/users', roles: ['administrator'], page: 'Users', group: 'people' },
  { label: 'Students', path: '/students', roles: ['coordinator', 'administrator'], page: 'Students', group: 'people' },
  { label: 'Advising students', path: '/advising-students', roles: ['advisor'], page: 'AdvisingStudents', group: 'people' },
  { label: 'Student details', path: '/students/:id', roles: ['advisor', 'coordinator', 'administrator'], page: 'StudentDetails', hidden: true },
  { label: 'Advisors', path: '/advisors', roles: ['coordinator'], page: 'Advisors', group: 'people' },
  // --- Sprint 3 (M3): Advisor office hours & meetings ---
  { label: 'Office hours', path: '/office-hours', roles: ['advisor'], page: 'AdvisorOfficeHours', group: 'people' },
  { label: 'Advising overview', path: '/advising-overview', roles: ['coordinator'], page: 'AdvisingOverview', group: 'people' },
  { label: 'Schedule templates', path: '/templates', roles: ['coordinator'], page: 'Templates', group: 'scheduling' },

  { label: 'Academic terms', path: '/terms', roles: ['administrator'], page: 'Terms', group: 'catalogue' },
  { label: 'Course catalogue', path: '/courses', roles: ['administrator'], page: 'Courses', group: 'catalogue' },
  { label: 'Course offerings', path: '/offerings', roles: ['administrator'], page: 'Offerings', group: 'catalogue' },
  // --- Sprint 2 pages (added once by M1) ---
  { label: 'Schedule builder', path: '/schedule-builder/:studentId', roles: ['advisor', 'coordinator'], page: 'ScheduleBuilder', hidden: true },
  { label: 'Request extra hours', path: '/extra-hours/new/:studentId', roles: ['advisor'], page: 'ExtraHoursRequest', hidden: true },
  {
    label: 'Extra-hours requests',
    path: '/extra-hours-requests',
    roles: ['advisor', 'coordinator'],
    page: 'ExtraHoursRequests',
    group: { advisor: 'requests', coordinator: 'extrahours' },
  },
  { label: 'Extra-hours details', path: '/extra-hours-requests/:id', roles: ['advisor', 'coordinator'], page: 'ExtraHoursRequestDetails', hidden: true },
  { label: 'Pay extra hours', path: '/pay-extra-hours/:requestId', roles: ['student'], studentTypes: ['advising'], page: 'PayExtraHours', hidden: true },
  { label: 'Mandatory removals', path: '/mandatory-removals', roles: ['coordinator'], page: 'MandatoryRemovals', group: 'requests' },
  { label: 'Removal details', path: '/mandatory-removals/:id', roles: ['coordinator'], page: 'MandatoryRemovalDetails', hidden: true },
  { label: 'Slot-change requests', path: '/slot-change-requests', roles: ['advisor', 'coordinator'], page: 'SlotChangeRequests', group: 'requests' },
  { label: 'Slot-change details', path: '/slot-change-requests/:id', roles: ['advisor', 'coordinator'], page: 'SlotChangeDetails', hidden: true },
  { label: 'Request slot change', path: '/request-slot-change', roles: ['student'], studentTypes: ['advising'], page: 'RequestSlotChange', group: 'slotchanges' },
  { label: 'My slot changes', path: '/my-slot-changes', roles: ['student'], studentTypes: ['advising'], page: 'MySlotChanges', group: 'slotchanges' },
  {
    label: 'Financial records',
    path: '/financial-records',
    roles: ['coordinator', 'administrator'],
    page: 'FinancialRecords',
    group: { coordinator: 'extrahours', administrator: 'records' },
  },
  { label: 'Record details', path: '/financial-records/:id', roles: ['coordinator', 'administrator'], page: 'FinancialRecordDetails', hidden: true },
  { label: 'Graduation plans', path: '/graduation-plans', roles: ['advisor', 'coordinator'], page: 'GraduationPlans', group: { coordinator: 'graduation' } },
  { label: 'Graduation plan details', path: '/graduation-plans/:id', roles: ['advisor', 'coordinator'], page: 'GraduationPlanDetails', hidden: true },
  { label: 'Graduation plan builder', path: '/graduation-plan-builder/:studentId', roles: ['advisor'], page: 'GraduationPlanBuilder', hidden: true },
  { label: 'Exit-exam request', path: '/exit-exam-request/:studentId', roles: ['advisor'], page: 'ExitExamRequest', hidden: true },
  { label: 'Exit-exam requests', path: '/exit-exam-requests', roles: ['coordinator'], page: 'ExitExamRequests', group: 'graduation' },
  { label: 'My graduation plan', path: '/my-graduation-plan', roles: ['student'], studentTypes: ['advising'], page: 'MyGraduationPlan', group: 'studentGraduation' },
  { label: 'My exit exam', path: '/my-exit-exam', roles: ['student'], studentTypes: ['advising'], page: 'MyExitExam', group: 'studentGraduation' },
  {
    label: 'Schedule history',
    path: '/schedule-history',
    roles: ['coordinator', 'administrator'],
    page: 'ScheduleHistory',
    group: { coordinator: 'scheduling', administrator: 'records' },
  },
  { label: 'Pending work', path: '/pending-work', roles: ['coordinator'], page: 'PendingWork' },
];

// The group key an item belongs to for a role, or null for a top-level link.
export function groupKeyFor(item, role) {
  if (!item.group) return null;
  if (typeof item.group === 'string') return item.group;
  return item.group[role] || null;
}
