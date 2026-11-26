import { useEffect, useState } from 'react';

// Owner: M8 | Requirement 58 - advisor/coordinator views an advising student's preferences
// Usage: <StudentPreferencesPanel studentId={student._id} />
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const LABELS = {
  desiredDaysOff: 'Desired days off',
  preferredDays: 'Preferred days',
  avoidedDays: 'Avoided days',
  preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges',
  preferredGroups: 'Preferred groups',
};

function getToken() {
  // CHECK: use the same key your login code saves the token under
  return localStorage.getItem('token');
}

function formatValue(key, prefs) {
  const value = prefs[key];
  if (!value || value.length === 0) return 'None';
  if (key.endsWith('TimeRanges')) return value.map((r) => `${r.start} to ${r.end}`).join(', ');
  return value.join(', ');
}

export default function StudentPreferencesPanel({ studentId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentId) return;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_URL}/api/preferences/student/${studentId}`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || 'Could not load preferences');
        setData(json);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [studentId]);

  if (loading) return <p>Loading preferences...</p>;
  if (error) return <p style={{ color: 'crimson' }}>{error}</p>;

  const prefs = data.preferences;

  return (
    <div style={{ border: '1px solid var(--border-strong)', borderRadius: 12, padding: 20, marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Scheduling preferences</h2>

      {!prefs ? (
        <p>
          This student has not submitted any scheduling preferences yet. A schedule can still
          be created without them.
        </p>
      ) : (
        <>
          <p style={{ color: 'var(--ink-2)' }}>
            Last updated: {new Date(prefs.updatedAt).toLocaleString('en-GB')}
          </p>

          <h3>Priority order (top = most important)</h3>
          <ol>
            {(prefs.priorityOrder?.length ? prefs.priorityOrder : Object.keys(LABELS)).map((key) => (
              <li key={key} style={{ marginBottom: 4 }}>
                <strong>{LABELS[key]}:</strong> {formatValue(key, prefs)}
              </li>
            ))}
          </ol>

          <h3>Note</h3>
          <p>{prefs.note ? prefs.note : 'No note.'}</p>

          <p style={{ color: 'var(--muted)', fontSize: 14 }}>
            Preferences are not guaranteed and cannot override course requirements,
            prerequisites, capacity, clashes or credit-hour limits.
          </p>
        </>
      )}
    </div>
  );
}