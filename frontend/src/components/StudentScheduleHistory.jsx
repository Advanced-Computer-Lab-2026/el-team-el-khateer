import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M1 - req 123. Table of schedule processing and reopening entries.
// Used by the global page (ScheduleHistory) and, with a studentId, inside a student's details.
export function HistoryTable({ entries, showStudent }) {
  if (entries.length === 0) return <p>No schedule history found.</p>;
  return (
    <table>
      <thead>
        <tr>
          {showStudent && <th>Student ID</th>}
          <th>Action</th>
          <th>Version</th>
          <th>Staff member</th>
          <th>Email</th>
          <th>Role</th>
          <th>Date and time</th>
          <th>Reopening reason</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.id}>
            {showStudent && <td>{e.studentId}</td>}
            <td>{e.action}</td>
            <td>{e.version}</td>
            <td>{e.staff.fullName}</td>
            <td>{e.staff.email}</td>
            <td>{e.staff.role}</td>
            <td>{new Date(e.date).toLocaleString()}</td>
            <td>{e.reason || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// A student's own history, shown inside their advising details.
export default function StudentScheduleHistory({ studentId }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get(`/schedule-history/student/${encodeURIComponent(studentId)}`)
      .then((data) => {
        if (!cancelled) {
          setEntries(data);
          setError('');
        }
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  return (
    <section style={{ marginTop: '1.5rem' }}>
      <h2>Schedule history</h2>
      {loading && <p>Loading schedule history...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && <HistoryTable entries={entries} showStudent={false} />}
    </section>
  );
}
