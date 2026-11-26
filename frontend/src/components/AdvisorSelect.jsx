import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M3 - requirement 14. Shown on the Student Details page (M5).
// The Coordinator assigns or reassigns an advising student's advisor.
// Usage: <AdvisorSelect student={student} onChanged={(advisor) => ...} />
// `student` must contain studentId, studentType and advisor ({ fullName, email } or null).
// Saving uses PUT /api/advisors/assignments/:studentId, which keeps the advisor history.

const RED = '#b42318';
const GREEN = '#027a48';
const ORANGE = '#b54708';

export default function AdvisorSelect({ student, onChanged }) {
  const { user } = useAuth();
  const isCoordinator = user && user.role === 'coordinator';
  const isAdvising = student && student.studentType === 'advising';

  const [advisors, setAdvisors] = useState([]); // advisors in the advising system
  const [chosen, setChosen] = useState(''); // email of the advisor picked in the dropdown
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  // Load the advisors once (only when this section will actually be shown)
  useEffect(() => {
    if (!isCoordinator || !isAdvising) return;
    api
      .get('/advisors')
      .then(setAdvisors)
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  }, [isCoordinator, isAdvising]);

  // Only the Coordinator assigns advisors, and only advising students have one
  if (!isCoordinator || !isAdvising) return null;

  const currentEmail = student.advisor ? student.advisor.email : '';
  // The current advisor is missing from the list = they were removed from the advising system
  const currentRemoved =
    Boolean(student.advisor) && advisors.length > 0 && !advisors.some((a) => a.email === currentEmail);

  async function handleSave() {
    if (!chosen) return;
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.put(`/advisors/assignments/${encodeURIComponent(student.studentId)}`, {
        advisorEmail: chosen,
      });
      setMessage({ type: 'success', text: result.message });
      setChosen('');
      if (onChanged) onChanged(result.student.advisor); // lets the page show the new advisor
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <p>
        <strong>{student.advisor ? 'Reassign advisor:' : 'Assign an advisor:'}</strong>
      </p>

      {currentRemoved && (
        <p style={{ color: ORANGE }}>
          The current advisor was removed from the advising system. Please choose a new advisor.
        </p>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <select
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
          disabled={busy}
          aria-label={`New advisor for ${student.fullName}`}
        >
          <option value="">Choose an advisor...</option>
          {advisors.map((a) => (
            <option key={a.email} value={a.email} disabled={a.email === currentEmail}>
              {a.fullName} ({a.email}){a.email === currentEmail ? ' - current' : ''}
            </option>
          ))}
        </select>
        <button type="button" onClick={handleSave} disabled={busy || !chosen}>
          {busy ? 'Saving...' : 'Save'}
        </button>
      </div>

      {message.text && (
        <p
          role={message.type === 'error' ? 'alert' : 'status'}
          style={{ color: message.type === 'error' ? RED : GREEN }}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}