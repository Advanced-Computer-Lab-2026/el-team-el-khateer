// Owner: M1. One entry per page. 'roles' decides who sees the menu item AND who can open the route.
// Only M1 edits this file. Tell M1 if your page needs a different role list.
// role values: 'student' | 'advisor' | 'coordinator' | 'administrator'
// (Student-type specific pages, e.g. advising-only, are guarded inside the page with user.studentType.)
// Optional studentTypes: ['normal'] hides the menu item from the other student type (advising students).
export const navItems = [
  { label: 'Profile', path: '/profile', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Profile' },
  { label: 'Notifications', path: '/notifications', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Notifications' },

  { label: 'My schedule', path: '/schedule', roles: ['student'], page: 'Schedule' },
  { label: 'Registered courses', path: '/registered-courses', roles: ['student'], page: 'RegisteredCourses' },
  { label: 'Swap groups', path: '/swap-groups', roles: ['student'], studentTypes: ['normal'], page: 'SwapGroups' },
  { label: 'My advisor', path: '/my-advisor', roles: ['student'], page: 'MyAdvisor' },
  { label: 'Preferences', path: '/preferences', roles: ['student'], page: 'Preferences' },
  { label: 'Wallet', path: '/wallet', roles: ['student'], page: 'Wallet' },
  { label: 'Academic history', path: '/academic-history', roles: ['student', 'advisor', 'coordinator'], page: 'AcademicHistory' },
{
  label: 'Transcript',
  path: '/transcript',
  roles: ['student'],
  page: 'Transcript',
},

{
    label: 'Users',
    path: '/users',
    roles: ['administrator'],
    page: 'Users',
  },

  
  { label: 'Students', path: '/students', roles: ['coordinator', 'administrator'], page: 'Students' },
  { label: 'Advising students', path: '/advising-students', roles: ['advisor'], page: 'AdvisingStudents' },
  { label: 'Student details', path: '/students/:id', roles: ['advisor', 'coordinator', 'administrator'], page: 'StudentDetails', hidden: true },
  { label: 'Advisors', path: '/advisors', roles: ['coordinator'], page: 'Advisors' },
  { label: 'Schedule templates', path: '/templates', roles: ['coordinator'], page: 'Templates' },

  { label: 'Academic terms', path: '/terms', roles: ['administrator'], page: 'Terms' },
  { label: 'Course catalogue', path: '/courses', roles: ['administrator'], page: 'Courses' },
  { label: 'Course offerings', path: '/offerings', roles: ['administrator'], page: 'Offerings' },
  // --- Sprint 2 pages (added once by M1) ---
  { label: 'Schedule builder', path: '/schedule-builder/:studentId', roles: ['advisor', 'coordinator'], page: 'ScheduleBuilder', hidden: true },
  { label: 'Request extra hours', path: '/extra-hours/new/:studentId', roles: ['advisor'], page: 'ExtraHoursRequest', hidden: true },
  { label: 'Extra-hours requests', path: '/extra-hours-requests', roles: ['advisor', 'coordinator'], page: 'ExtraHoursRequests' },
  { label: 'Extra-hours details', path: '/extra-hours-requests/:id', roles: ['advisor', 'coordinator'], page: 'ExtraHoursRequestDetails', hidden: true },
  { label: 'My extra hours', path: '/my-extra-hours', roles: ['student'], page: 'MyExtraHours' },
  { label: 'Pay extra hours', path: '/pay-extra-hours/:requestId', roles: ['student'], page: 'PayExtraHours', hidden: true },
  { label: 'Open swaps', path: '/open-swaps', roles: ['student'], studentTypes: ['normal'], page: 'OpenSwaps' },
  { label: 'My swaps', path: '/my-swaps', roles: ['student'], studentTypes: ['normal'], page: 'MySwaps' },
  { label: 'Mandatory removals', path: '/mandatory-removals', roles: ['coordinator'], page: 'MandatoryRemovals' },
  { label: 'Removal details', path: '/mandatory-removals/:id', roles: ['coordinator'], page: 'MandatoryRemovalDetails', hidden: true },
  { label: 'Slot-change requests', path: '/slot-change-requests', roles: ['advisor', 'coordinator'], page: 'SlotChangeRequests' },
  { label: 'Slot-change details', path: '/slot-change-requests/:id', roles: ['advisor', 'coordinator'], page: 'SlotChangeDetails', hidden: true },
  { label: 'Request slot change', path: '/request-slot-change', roles: ['student'], studentTypes: ['advising'], page: 'RequestSlotChange' },
  { label: 'My slot changes', path: '/my-slot-changes', roles: ['student'], studentTypes: ['advising'], page: 'MySlotChanges' },
  { label: 'Financial records', path: '/financial-records', roles: ['coordinator', 'administrator'], page: 'FinancialRecords' },
  { label: 'Record details', path: '/financial-records/:id', roles: ['coordinator', 'administrator'], page: 'FinancialRecordDetails', hidden: true },
  { label: 'Graduation plans', path: '/graduation-plans', roles: ['advisor', 'coordinator'], page: 'GraduationPlans' },
  { label: 'Graduation plan details', path: '/graduation-plans/:id', roles: ['advisor', 'coordinator'], page: 'GraduationPlanDetails', hidden: true },
  { label: 'Graduation plan builder', path: '/graduation-plan-builder/:studentId', roles: ['advisor'], page: 'GraduationPlanBuilder', hidden: true },
  { label: 'Exit-exam request', path: '/exit-exam-request/:studentId', roles: ['advisor'], page: 'ExitExamRequest', hidden: true },
  { label: 'Exit-exam requests', path: '/exit-exam-requests', roles: ['coordinator'], page: 'ExitExamRequests' },
  { label: 'My graduation plan', path: '/my-graduation-plan', roles: ['student'], page: 'MyGraduationPlan' },
  { label: 'My exit exam', path: '/my-exit-exam', roles: ['student'], page: 'MyExitExam' },
  { label: 'Schedule history', path: '/schedule-history', roles: ['coordinator', 'administrator'], page: 'ScheduleHistory' },
  { label: 'Pending work', path: '/pending-work', roles: ['coordinator'], page: 'PendingWork' },
  { label: 'Calendar sync', path: '/calendar-sync', roles: ['student'], page: 'CalendarSync' },
];