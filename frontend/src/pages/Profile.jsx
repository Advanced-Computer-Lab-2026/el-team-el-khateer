import { useEffect, useState } from 'react';
import { api } from '../api/client';
import Section from '../components/Section';
import MyAdvisor from './MyAdvisor';

// Owner: M3 - requirement 4: view my profile information applicable to my role.

const ROLE_LABELS = {
  student: 'Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator',
};

const STUDENT_TYPE_LABELS = {
  normal: 'Normal Student',
  advising: 'Advising Student',
};

// What each role does in this system, shown on the profile so the page is useful for staff too (the API only returns name, email and role for them).
const ROLE_ABOUT = {
  student: {
    normal: [
      'See your weekly schedule and download it to your calendar.',
      'Swap course groups with other students, or open a swap for anyone to take.',
      'Get notified when a swap is taken or your schedule changes.',
    ],
    advising: [
      'Follow your schedule, meetings and requests with your advisor.',
      'Request slot changes and extra hours, and pay for approved extra hours from your wallet.',
      'Track your academic record, transcript and graduation plan.',
    ],
  },
  advisor: [
    'Review your advising students, their records and their graduation plans.',
    'Approve or reject slot-change and extra-hours requests.',
    'Set your office hours and build schedules for the students you advise.',
  ],
  coordinator: [
    'Work through the pending-work queue: every request that needs a decision.',
    'Manage students, advisors, schedule templates and graduation plans.',
    'Review mandatory removals, exit-exam requests and financial records.',
  ],
  administrator: [
    'Create and manage user accounts for students, advisors and coordinators.',
    'Maintain academic terms, the course catalogue and course offerings.',
    'Audit schedule history and financial records.',
  ],
};

export default function Profile() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  // Load the logged-in user's profile once, when the page opens
  useEffect(() => {
    api
      .get('/profile')
      .then((data) => setProfile(data))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p role="alert" style={{ color: '#b42318' }}>{error}</p>;
  if (!profile) return <p>Loading profile...</p>;

  // Sections stack top to bottom; each one is its own panel with one field per row.
  const sections = [
    {
      title: 'Account',
      rows: [
        ['Full name', profile.fullName],
        ['GUC email', profile.email],
        ['Role', ROLE_LABELS[profile.role] || profile.role],
      ],
    },
  ];

  if (profile.role === 'student') {
    const isAdvising = profile.studentType === 'advising';
    const scheduleStatus = ['Schedule status', profile.scheduleStatus || 'Not available yet'];

    sections.push({
      title: 'Student record',
      rows: [
        ['Student ID', profile.studentId],
        ['Student type', STUDENT_TYPE_LABELS[profile.studentType] || profile.studentType],
        ['Major', profile.major],
        ['Current semester', profile.currentSemester],
        ['Academic standing', profile.academicStanding],
        ...(isAdvising ? [] : [scheduleStatus]),
      ],
    });

    // Advising students also get the advisor's contact card (below), so the schedule status lives here for them.
    if (isAdvising) sections[sections.length - 1].rows.push(scheduleStatus);
  }

  const initials = (profile.fullName || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

  return (
    <div className="sections profile-page">
      <section className="section profile-hero">
        <span className="avatar avatar-xl" aria-hidden="true">{initials}</span>
        <div>
          <h1 className="profile-name">{profile.fullName}</h1>
          <p className="profile-sub">{ROLE_LABELS[profile.role] || profile.role} · {profile.email}</p>
        </div>
      </section>

      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          <dl className="dl dl-grid">
            {section.rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value ?? '-'}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}

      <Section title="What you can do here">
        <ul className="role-list">
          {(profile.role === 'student'
            ? ROLE_ABOUT.student[profile.studentType] || ROLE_ABOUT.student.normal
            : ROLE_ABOUT[profile.role] || []
          ).map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Section>

      {profile.role === 'student' && profile.studentType === 'advising' && (
        <Section title="Contact your advisor"><MyAdvisor /></Section>
      )}
    </div>
  );
}
