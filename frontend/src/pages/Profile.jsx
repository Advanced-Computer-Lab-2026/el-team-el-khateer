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

  // Fields every role sees
  const rows = [
    ['Full name', profile.fullName],
    ['GUC email', profile.email],
    ['Role', ROLE_LABELS[profile.role] || profile.role],
  ];

  // Extra fields only students see
  if (profile.role === 'student') {
    rows.push(
      ['Student ID', profile.studentId],
      ['Student type', STUDENT_TYPE_LABELS[profile.studentType] || profile.studentType],
      ['Major', profile.major],
      ['Current semester', profile.currentSemester],
      ['Academic standing', profile.academicStanding]
    );

    // Only advising students have an assigned advisor
    if (profile.studentType === 'advising') {
      rows.push([
        'Assigned advisor',
        profile.advisor
          ? `${profile.advisor.fullName} (${profile.advisor.email})`
          : 'Not assigned yet',
      ]);
    }

    rows.push(['Schedule status', profile.scheduleStatus || 'Not available yet']);
  }

  return (
    <div>
      <h2>My profile</h2>
      <table>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th style={{ textAlign: 'left', paddingRight: 24 }}>{label}</th>
              <td>{value ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}