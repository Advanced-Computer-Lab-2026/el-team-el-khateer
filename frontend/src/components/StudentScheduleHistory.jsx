import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Same look as the other list pages (white panel, cell style, pill badges).
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };
const head = { ...cell, background: 'var(--surface-2)', fontWeight: 600, fontSize: 13, color: 'var(--ink-2)', whiteSpace: 'nowrap' };
const muted = { color: 'var(--muted)', fontSize: 13 };
const ACTION_COLORS = {
  Processed: { background: '#d1fadf', color: '#067647' },
  Reopened: { background: '#fef0c7', color: '#b54708' },
};
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };

export function Badge({ colors = GREY, children }) {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>{children}</span>;
}

const roleName = (role) => (role ? role.charAt(0).toUpperCase() + role.slice(1) : '');
const dateText = (value) =>
  new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Owner: M1 - req 123. Table of schedule processing and reopening entries.
// Used by the global page (ScheduleHistory) and, with a studentId, inside a student's details.
export function HistoryTable({ entries, showStudent, emptyText = 'No schedule history found.' }) {
  if (entries.length === 0) return <p style={{ ...muted, margin: 0, padding: '12px 0' }}>{emptyText}</p>;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr>
            {showStudent && <th style={head}>Student ID</th>}
            <th style={head}>Action</th>
            <th style={head}>Version</th>
            <th style={head}>Staff member</th>
            <th style={head}>Role</th>
            <th style={head}>Date and time</th>
            <th style={head}>Reopening reason</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              {showStudent && <td style={{ ...cell, fontWeight: 600, whiteSpace: 'nowrap' }}>{e.studentId}</td>}
              <td style={cell}>
                <Badge colors={ACTION_COLORS[e.action]}>{e.action}</Badge>
              </td>
              <td style={{ ...cell, whiteSpace: 'nowrap' }}>v{e.version}</td>
              <td style={cell}>
                <div>{e.staff.fullName}</div>
                <div style={muted}>{e.staff.email}</div>
              </td>
              <td style={cell}>
                <Badge>{roleName(e.staff.role)}</Badge>
              </td>
              <td style={{ ...cell, whiteSpace: 'nowrap' }}>{dateText(e.date)}</td>
              <td style={{ ...cell, maxWidth: 320, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {e.reason || <span style={muted}>—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
    <section style={{ background: 'var(--card)', padding: 10, borderRadius: 6, marginTop: 12 }}>
      <h2 style={{ marginTop: 0 }}>Schedule history</h2>
      {loading && <p style={muted}>Loading schedule history...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!loading && !error && <HistoryTable entries={entries} showStudent={false} />}
    </section>
  );
}
