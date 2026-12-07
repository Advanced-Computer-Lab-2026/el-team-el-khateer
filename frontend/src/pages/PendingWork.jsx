import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import Section from '../components/Section';

// Owner: M4 - req 122. Coordinator pending-work dashboard (the Administrator can read it).
// Every student's calculated workflow status and blocking step, the requests waiting for a decision,
// and the normal-student swaps, grouped by student type, request type or Advisor. Read-only.

// Same look as the other pages (white panel, rounded controls, cell style, pill badges).
const panel = { background: 'var(--card)', padding: 10, borderRadius: 6, marginBottom: 8 };
const control = { padding: '6px 10px', borderRadius: 6, fontSize: 14, border: '1px solid var(--border-strong)', background: 'var(--field)', color: 'var(--ink)', height: 34 };
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };
const head = { ...cell, background: 'var(--surface-2)', fontWeight: 600, fontSize: 13, color: 'var(--ink-2)', whiteSpace: 'nowrap' };
const muted = { color: 'var(--muted)', fontSize: 13 };
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };
const AMBER = { background: '#fef0c7', color: '#b54708' };
const GREEN = { background: '#d1fadf', color: '#067647' };
const BLUE = { background: '#e8dcc0', color: '#6a1a30' };
const RED = { background: '#fae3d9', color: '#b42318' };

const STATUS_COLORS = {
  'Schedule Not Assigned': RED,
  'Schedule Assigned': GREEN,
  'Swap Request Open': BLUE,
  'Swap Completed': GREEN,
  'Swap Withdrawn': GREY,
  'Swap Expired': GREY,
  'Not Started': GREY,
  Draft: BLUE,
  'Ready for Student Review': BLUE,
  'Change Request Pending': AMBER,
  'Pending Approval': AMBER,
  'Awaiting Payment Choice': AMBER,
  'Deferred to Next Installment': BLUE,
  'Ready to Process': GREEN,
  Processed: GREEN,
  Reopened: AMBER,
};

const GROUPS = [
  { value: 'studentType', label: 'Student type' },
  { value: 'requestType', label: 'Request type' },
  { value: 'advisor', label: 'Advisor' },
];

const dateText = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';

function Badge({ colors = GREY, children }) {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>{children}</span>;
}

function Stat({ label, value, hint }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div style={muted}>{hint}</div>}
    </div>
  );
}

function StudentLink({ student }) {
  return (
    <>
      <Link to={`/students/${encodeURIComponent(student.studentId)}`} style={{ whiteSpace: 'nowrap' }}>
        {student.fullName}
      </Link>
      <div style={muted}>{student.studentId}</div>
    </>
  );
}

// One group of students. `requestFilter` limits the "awaiting action" column to one request type.
function GroupTable({ rows, typeLabel, requestFilter }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr>
            <th style={head}>Student</th>
            <th style={head}>Type</th>
            <th style={head}>Advisor</th>
            <th style={head}>Workflow status</th>
            <th style={head}>Blocking step</th>
            <th style={head}>Awaiting action</th>
            <th style={head}>Last update</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const requests = requestFilter ? s.pendingRequests.filter((r) => r.type === requestFilter) : s.pendingRequests;
            return (
              <tr key={s._id}>
                <td style={cell}><StudentLink student={s} /></td>
                <td style={{ ...cell, textTransform: 'capitalize' }}>{s.studentType}</td>
                <td style={cell}>{s.advisor ? s.advisor.fullName : '-'}</td>
                <td style={cell}><Badge colors={STATUS_COLORS[s.workflowStatus]}>{s.workflowStatus}</Badge></td>
                <td style={{ ...cell, maxWidth: 320 }}>{s.blockingStep === 'None' ? <span style={muted}>None</span> : s.blockingStep}</td>
                <td style={cell}>
                  {requests.length === 0 && <span style={muted}>-</span>}
                  {requests.map((r) => (
                    <div key={r.id}>
                      <Link to={r.path}>{typeLabel[r.type] || r.type}</Link>
                      <span style={muted}> {r.summary}</span>
                    </div>
                  ))}
                </td>
                <td style={{ ...cell, whiteSpace: 'nowrap' }}>{dateText(s.lastUpdate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SwapTable({ swaps, completed }) {
  if (swaps.length === 0) return <p style={{ ...muted, margin: 0 }}>None.</p>;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr>
            <th style={head}>Requester</th>
            <th style={head}>Current group</th>
            <th style={head}>Desired group(s)</th>
            {completed && <th style={head}>Completed by</th>}
            <th style={head}>{completed ? 'Completed' : 'Requested'}</th>
          </tr>
        </thead>
        <tbody>
          {swaps.map((s) => (
            <tr key={s._id}>
              <td style={cell}>{s.requester ? <StudentLink student={s.requester} /> : '-'}</td>
              <td style={cell}>{s.currentGroup}</td>
              <td style={cell}>{s.desiredGroups.join('; ')}</td>
              {completed && <td style={cell}>{s.completedBy ? <StudentLink student={s.completedBy} /> : '-'}</td>}
              <td style={{ ...cell, whiteSpace: 'nowrap' }}>{dateText(completed ? s.completedAt : s.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Builds [{ key, title, rows, requestFilter }] for the chosen grouping.
function buildGroups(students, groupBy, requestTypes, typeLabel) {
  const groups = new Map();
  const add = (key, title, student, requestFilter) => {
    if (!groups.has(key)) groups.set(key, { key, title, rows: [], requestFilter });
    groups.get(key).rows.push(student);
  };

  if (groupBy === 'studentType') {
    students.forEach((s) => add(s.studentType, s.studentType === 'normal' ? 'Normal students' : 'Advising students', s));
    return ['normal', 'advising'].map((k) => groups.get(k)).filter(Boolean);
  }

  if (groupBy === 'advisor') {
    students.forEach((s) => {
      if (s.advisor) add(`a-${s.advisor._id}`, s.advisor.fullName, s);
      else if (s.studentType === 'advising') add('unassigned', 'No Advisor assigned', s);
      else add('normal', 'Normal students (no Advisor)', s);
    });
    return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title));
  }

  // Request type: a student with several pending requests appears under each type
  requestTypes.forEach((t) => {
    students.filter((s) => s.pendingRequests.some((r) => r.type === t.value)).forEach((s) => add(t.value, typeLabel[t.value], s, t.value));
  });
  students.filter((s) => s.pendingRequests.length === 0).forEach((s) => add('none', 'No request awaiting action', s));
  const order = [...requestTypes.map((t) => t.value), 'none'];
  return order.map((k) => groups.get(k)).filter(Boolean);
}

export default function PendingWork() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [groupBy, setGroupBy] = useState('studentType');
  const [status, setStatus] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/dashboard/pending-work')
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const typeLabel = useMemo(
    () => Object.fromEntries((data ? data.requestTypes : []).map((t) => [t.value, t.label])),
    [data]
  );

  const visible = useMemo(() => {
    if (!data) return [];
    return data.students.filter((s) => (!status || s.workflowStatus === status) && (!onlyPending || s.pendingRequests.length > 0));
  }, [data, status, onlyPending]);

  const groups = useMemo(
    () => (data ? buildGroups(visible, groupBy, data.requestTypes, typeLabel) : []),
    [data, visible, groupBy, typeLabel]
  );

  if (loading) return <p style={muted}>Loading pending work...</p>;
  if (error) return <p role="alert" style={{ color: '#b42318' }}>{error}</p>;
  if (!data) return null;

  const { counts } = data;
  const filtering = Boolean(status) || onlyPending;

  return (
    <div className="sections">
      <Section title="Overview">
        <p style={{ ...muted, marginTop: 0 }}>
          Every student's workflow status and the requests waiting for a decision{data.term ? `, ${data.term}` : ''}.
          Statuses are calculated from completed actions and cannot be changed here.
        </p>
        <div className="stat-row" style={{ marginBottom: 0 }}>
          <Stat label="Students" value={counts.students} hint={`${counts.byStudentType.normal || 0} normal, ${counts.byStudentType.advising || 0} advising`} />
          <Stat label="Requests awaiting action" value={counts.pendingRequests} />
          {data.requestTypes.map((t) => (
            <Stat key={t.value} label={t.label} value={counts.byRequestType[t.value] || 0} />
          ))}
          <Stat label="Open swaps" value={counts.openSwaps} hint="Normal students" />
          <Stat label="Completed swaps" value={counts.completedSwaps} hint="Normal students" />
        </div>
      </Section>

      <Section title="Students">
        <div className="filter-bar">
          <div className="filter">
            <span>Group by</span>
            <div role="group" aria-label="Group by" style={{ display: 'flex', gap: 4 }}>
              {GROUPS.map((g) => (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={groupBy === g.value}
                  onClick={() => setGroupBy(g.value)}
                  className={groupBy === g.value ? 'btn-primary' : ''}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <label className="filter">
            <span>Workflow status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ minWidth: 220 }}>
              <option value="">All statuses</option>
              {data.workflowStatuses.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: 34 }}>
            <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
            <span style={{ fontSize: 14 }}>Only students with requests awaiting action</span>
          </label>
          <button type="button" disabled={!filtering} onClick={() => { setStatus(''); setOnlyPending(false); }}>
            Clear
          </button>
        </div>

        {groups.length === 0 && (
          <p className="empty-note">{filtering ? 'No students match these filters.' : 'No students yet.'}</p>
        )}

        <div className="stack">
          {groups.map((g) => {
            const awaiting = g.rows.reduce(
              (sum, s) => sum + (g.requestFilter ? s.pendingRequests.filter((r) => r.type === g.requestFilter) : s.pendingRequests).length,
              0
            );
            return (
              <details key={g.key} className="term-card">
                <summary className="term-head">
                  <h3>{g.title}</h3>
                  <span style={muted}>
                    {g.rows.length} {g.rows.length === 1 ? 'student' : 'students'}, {awaiting} {awaiting === 1 ? 'request' : 'requests'} awaiting action
                  </span>
                </summary>
                <div style={{ padding: 10 }}>
                  <GroupTable rows={g.rows} typeLabel={typeLabel} requestFilter={g.requestFilter} />
                </div>
              </details>
            );
          })}
        </div>
      </Section>

      <Section title="Swaps">
        <div className="stack">
          <details className="term-card">
            <summary className="term-head">
              <h3>Open swaps ({data.swaps.open.length})</h3>
            </summary>
            <div style={{ padding: 10 }}><SwapTable swaps={data.swaps.open} /></div>
          </details>
          <details className="term-card">
            <summary className="term-head">
              <h3>Completed swaps ({data.swaps.completed.length})</h3>
            </summary>
            <div style={{ padding: 10 }}><SwapTable swaps={data.swaps.completed} completed /></div>
          </details>
        </div>
      </Section>
    </div>
  );
}
