import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M3 - requirement 14. Shown on the Advisors page (Coordinator).
// Assign or reassign an advisor to each advising student, and view their advisor history.

const RED = '#b42318';
const GREEN = '#027a48';
const ORANGE = '#b54708';
const cell = { padding: 6, textAlign: 'left' };

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Unknown';
}

export default function AdvisorAssignments({ refreshKey }) {
  const [data, setData] = useState(null); // { students, advisors } (null = still loading)
  const [loadError, setLoadError] = useState('');
  const [choice, setChoice] = useState({}); // studentId -> chosen advisor email
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const [historyFor, setHistoryFor] = useState(null); // student whose history is open
  const [history, setHistory] = useState([]);

  async function loadAssignments() {
    try {
      setData(await api.get('/advisors/assignments'));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }

  // Reload when the page opens and whenever advisors are added/removed above
  useEffect(() => {
    loadAssignments();
  }, [refreshKey]);

  async function loadHistory(student) {
    try {
      setHistory(await api.get(`/advisors/assignments/${encodeURIComponent(student.studentId)}/history`));
      setHistoryFor(student);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  // Req 14: assign or reassign the chosen advisor
  async function handleAssign(student) {
    const advisorEmail = choice[student.studentId];
    if (!advisorEmail) return;
    setMessage({ type: '', text: '' });
    setBusy(true);
    try {
      const result = await api.put(`/advisors/assignments/${encodeURIComponent(student.studentId)}`, {
        advisorEmail,
      });
      setMessage({ type: 'success', text: result.message });
      setChoice((current) => ({ ...current, [student.studentId]: '' }));
      await loadAssignments();
      if (historyFor && historyFor.studentId === student.studentId) await loadHistory(student);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <p role="alert" style={{ color: RED }}>{loadError}</p>;
  if (!data) return <p>Loading advising students...</p>;

  return (
    <div>
      <p style={{ marginTop: 0 }}>
        Choose an advisor for an advising student and click <strong>Assign</strong>. Students marked in orange
        have no advisor or an advisor who was removed from the advising system.
      </p>

      {message.text && (
        <p
          role={message.type === 'error' ? 'alert' : 'status'}
          style={{ color: message.type === 'error' ? RED : GREEN }}
        >
          {message.text}
        </p>
      )}

      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={cell}>Student ID</th>
            <th style={cell}>Name</th>
            <th style={cell}>Current advisor</th>
            <th style={cell}>New advisor</th>
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {data.students.map((s) => {
            const needsAdvisor = !s.advisor || !s.advisor.isInAdvisingSystem;
            const chosen = choice[s.studentId] || '';
            return (
              <tr key={s.studentId} style={{ borderTop: '1px solid var(--chip)' }}>
                <td style={cell}>{s.studentId}</td>
                <td style={cell}>{s.fullName}</td>
                <td style={{ ...cell, color: needsAdvisor ? ORANGE : undefined }}>
                  {!s.advisor && 'Not assigned'}
                  {s.advisor && s.advisor.fullName}
                  {s.advisor && !s.advisor.isInAdvisingSystem && ' (removed)'}
                </td>
                <td style={cell}>
                  <select
                    value={chosen}
                    onChange={(e) => setChoice((current) => ({ ...current, [s.studentId]: e.target.value }))}
                    disabled={busy}
                    aria-label={`New advisor for ${s.fullName}`}
                  >
                    <option value="">Choose an advisor...</option>
                    {data.advisors.map((a) => (
                      <option
                        key={a.email}
                        value={a.email}
                        disabled={s.advisor && s.advisor.email === a.email}
                      >
                        {a.fullName} ({a.email})
                      </option>
                    ))}
                  </select>
                </td>
                <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                  <button onClick={() => handleAssign(s)} disabled={busy || !chosen}>
                    {s.advisor ? 'Reassign' : 'Assign'}
                  </button>{' '}
                  <button onClick={() => loadHistory(s)} disabled={busy}>
                    History
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {historyFor && (
        <div style={{ marginTop: 8, padding: 8, border: '1px solid var(--border-strong)', borderRadius: 4, background: 'var(--card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>Advisor history: {historyFor.fullName} ({historyFor.studentId})</strong>
            <button onClick={() => setHistoryFor(null)}>Close</button>
          </div>
          {history.length === 0 ? (
            <p>No advisor changes recorded yet.</p>
          ) : (
            <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 8 }}>
              <thead>
                <tr>
                  <th style={cell}>Advisor</th>
                  <th style={cell}>From</th>
                  <th style={cell}>To</th>
                  <th style={cell}>Assigned by</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--chip)' }}>
                    <td style={cell}>{h.advisor ? h.advisor.fullName : 'Unknown'}</td>
                    <td style={cell}>{formatDate(h.assignedAt)}</td>
                    <td style={cell}>{h.current ? 'Current' : formatDate(h.endedAt)}</td>
                    <td style={cell}>{h.assignedBy ? h.assignedBy.fullName : 'Unknown'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}