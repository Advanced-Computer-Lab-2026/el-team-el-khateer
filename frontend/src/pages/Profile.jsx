import { useEffect, useState } from 'react';
import { api } from '../api/client';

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

    // Only advising students have an assigned advisor
    if (isAdvising) {
      sections.push({
        title: 'Advising',
        rows: [
          ['Assigned advisor', profile.advisor ? profile.advisor.fullName : 'Not assigned yet'],
          ...(profile.advisor ? [['Advisor email', profile.advisor.email]] : []),
          scheduleStatus,
        ],
      });
    }
  }

  return (
    <div className="page-narrow">
      <h2>My profile</h2>
      <div className="stack">
        {sections.map((section) => (
          <section className="panel" key={section.title} aria-labelledby={`profile-${section.title}`}>
            <h3 id={`profile-${section.title}`}>{section.title}</h3>
            <dl className="dl">
              {section.rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value ?? '-'}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
