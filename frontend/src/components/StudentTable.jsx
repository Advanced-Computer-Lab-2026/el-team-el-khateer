export const DEFAULT_COLUMNS = [
  { key: 'fullName', label: 'Full Name' },
  { key: 'email', label: 'GUC Email', render: (s) => <span style={{ fontSize: 12.5 }}>{s.email}</span> },
  { key: 'studentId', label: 'Student ID' },
  { key: 'studentType', label: 'Type' },
  { key: 'major', label: 'Major' },
  { key: 'currentSemester', label: 'Semester' },
  { key: 'advisor', label: 'Advisor', render: (s) => (s.advisor ? s.advisor.fullName : '—') },
  { key: 'workflowStatus', label: 'Workflow Status' },
  { key: 'blockingStep', label: 'Blocking Step' },
  {
    key: 'lastUpdate',
    label: 'Last Update',
    render: (s) => (s.lastUpdate ? new Date(s.lastUpdate).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '—'),
  },
];

// Short values that should stay on one line: a wrapped student ID makes every row taller.
const NOWRAP = new Set(['fullName', 'studentId', 'studentType', 'major', 'currentSemester', 'lastUpdate']);

export default function StudentTable({ students = [], columns = DEFAULT_COLUMNS, onSelect }) {
  if (students.length === 0) {
    return <p>No students found.</p>;
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={NOWRAP.has(c.key) ? { whiteSpace: 'nowrap' } : undefined}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr
  key={s._id}
  onClick={onSelect ? () => onSelect(s) : undefined}
  onKeyDown={
    onSelect
      ? (e) => {
          if (e.key === 'Enter') onSelect(s);
        }
      : undefined
  }
  tabIndex={onSelect ? 0 : undefined}
  style={onSelect ? { cursor: 'pointer' } : undefined}
>
              {columns.map((c) => (
                <td key={c.key} style={NOWRAP.has(c.key) ? { whiteSpace: 'nowrap' } : undefined}>{c.render ? c.render(s) : s[c.key] ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}