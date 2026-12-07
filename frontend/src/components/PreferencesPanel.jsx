import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M8 | Requirement 58 - advisor/coordinator views an advising student's preferences
// Usage: <PreferencesPanel studentId={student._id} />
const LABELS = {
  desiredDaysOff: 'Desired days off',
  preferredDays: 'Preferred days',
  avoidedDays: 'Avoided days',
  preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges',
  preferredGroups: 'Preferred groups',
};

function formatValue(key, prefs) {
  const value = prefs[key];
  if (!value || value.length === 0) return 'None';
  if (key.endsWith('TimeRanges')) return value.map((r) => `${r.start} to ${r.end}`).join(', ');
  return value.join(', ');
}

export default function PreferencesPanel({ studentId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const json = await api.get(`/preferences/student/${encodeURIComponent(studentId)}`);
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load preferences');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  if (!studentId) return <p>No student selected.</p>;
  if (loading) return <p>Loading preferences...</p>;
  if (error) return <p role="alert">{error}</p>;

  const prefs = data && data.preferences;

  return (
    <div style={{ border: '1px solid var(--border-strong)', borderRadius: 12, padding: 12, marginTop: 8 }}>
      <h2 style={{ marginTop: 0 }}>Scheduling preferences</h2>

      {!prefs ? (
        <p>
          This student has not submitted any scheduling preferences. A schedule can still be
          created without them.
        </p>
      ) : (
        <>
          <p>Last updated: {new Date(prefs.updatedAt).toLocaleString('en-GB')}</p>

          <h3>Priority order (1 = most important)</h3>
          <ol>
            {(prefs.priorityOrder && prefs.priorityOrder.length
              ? prefs.priorityOrder
              : Object.keys(LABELS)
            ).map((key) => (
              <li key={key} style={{ marginBottom: 4 }}>
                <strong>{LABELS[key]}:</strong> {formatValue(key, prefs)}
              </li>
            ))}
          </ol>

          <h3>Note from the student</h3>
          <p>{prefs.note ? prefs.note : 'No note.'}</p>

          {/* SchedulePal (M2): the sentence the student typed. Rendered as plain text, never as HTML. */}
          {prefs.originalText && (
            <details style={{ marginBottom: 12 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                Student's own words{prefs.parsedByAI ? ' (filled in with SchedulePal)' : ''}
              </summary>
              <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{prefs.originalText}</p>
            </details>
          )}
        </>
      )}

      <p style={{ fontSize: 14, marginBottom: 0 }}>
        Preferences can be satisfied when feasible, but all academic and scheduling rules
        (prerequisites, capacity, clashes, credit-hour limits) must still be followed.
      </p>
    </div>
  );
}