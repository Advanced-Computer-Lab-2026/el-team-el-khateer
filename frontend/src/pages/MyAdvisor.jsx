import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M3 - requirement 15: an advising student views the name and GUC email of their assigned advisor.

export default function MyAdvisor() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [advisor, setAdvisor] = useState(undefined); // undefined = still loading, null = none assigned
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdvising) return; // the menu item is shown to all students, but only advising students have advisors
    api
      .get('/advisors/me')
      .then((data) => setAdvisor(data.advisor))
      .catch((err) => setError(err.message));
  }, [isAdvising]);

  if (!isAdvising) {
    return (
      <div>
        <h2>My advisor</h2>
        <p>Advisors are assigned to advising students only.</p>
      </div>
    );
  }

  return (
    <div>
      <h2>My advisor</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && advisor === undefined && <p>Loading your advisor...</p>}
      {!error && advisor === null && <p>You don&apos;t have an assigned advisor yet.</p>}
      {!error && advisor && (
        <table>
          <tbody>
            <tr>
              <th style={{ textAlign: 'left', paddingRight: 24 }}>Name</th>
              <td>{advisor.fullName}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left', paddingRight: 24 }}>GUC email</th>
              <td>
                <a href={`mailto:${advisor.email}`}>{advisor.email}</a>
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}