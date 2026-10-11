// Owner: M1. One entry per page. 'roles' decides who sees the menu item AND who can open the route.
// Only M1 edits this file. Tell M1 if your page needs a different role list.
// role values: 'student' | 'advisor' | 'coordinator' | 'administrator'
// (Student-type specific pages, e.g. advising-only, are guarded inside the page with user.studentType.)
export const navItems = [
  { label: 'Profile', path: '/profile', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Profile' },
  { label: 'Notifications', path: '/notifications', roles: ['student', 'advisor', 'coordinator', 'administrator'], page: 'Notifications' },

  { label: 'My schedule', path: '/schedule', roles: ['student'], page: 'Schedule' },
  { label: 'Registered courses', path: '/registered-courses', roles: ['student'], page: 'RegisteredCourses' },
  { label: 'Swap groups', path: '/swap-groups', roles: ['student'], page: 'SwapGroups' },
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
];
