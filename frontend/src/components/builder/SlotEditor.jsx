import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { confirmDialog } from '../confirmDialog';

// Same table look as SlotList / Courses, same badge look as ScheduleStatus / Offerings,
// same button shape as the Assign buttons in SlotList.
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'middle' };
const band = { ...cell, background: 'var(--surface-2)', fontWeight: 600, fontSize: 13, color: 'var(--ink-2)' };
const panel = { background: '#fff', padding: 10, borderRadius: 6, marginBottom: 8 };
const GREEN = { background: '#d1fadf', color: '#067647' };
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };
const control = { padding: '4px 10px', borderRadius: 6, fontSize: 13, border: '1px solid var(--border-strong)', background: '#fff', color: 'var(--ink)' };
const TYPE_ORDER = { lecture: 0, tutorial: 1, lab: 2 };

const typeName = (type) => type.charAt(0).toUpperCase() + type.slice(1);
const timeText = (s) => `${s.day} ${s.startTime} - ${s.endTime}`;

function Badge({ colors = GREY, children }) {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>{children}</span>;
}

function ActionButton({ variant, disabled, children, ...props }) {
  const look = {
    primary: { background: 'var(--ink)', borderColor: 'var(--ink)', color: '#fff' },
    danger: { borderColor: '#fda29b', color: '#b42318' },
  }[variant] || {};
  return (
    <button
      type="button"
      disabled={disabled}
      style={{
        ...control,
        minWidth: 76,
        cursor: disabled ? 'not-allowed' : 'pointer',
        ...(disabled ? { color: 'var(--muted)', background: 'var(--surface-2)' } : look),
      }}
      {...props}
    >
      {children}
    </button>
  );
}

// Owner: M6 | Req 77 - change an assigned lecture, tutorial or lab slot to another group of the same type.
//             Req 78 - remove an assigned slot and release its seat.
export default function SlotEditor({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]); // from M7's GET /schedule-slots/:scheduleId
  const [choice, setChoice] = useState({}); // { [fromSlotId]: toSlotId }
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    setLoading(true);
    api
      .get(`/schedule-slots/${encodeURIComponent(scheduleId)}`)
      .then((data) => {
        if (cancelled) return;
        setCourses(data.courses || []);
        setChoice({});
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  // Courses that have at least one assigned slot, each with one row per assigned slot.
  const groups = courses
    .map((course) => ({
      course,
      rows: course.slots
        .filter((slot) => slot.selected)
        .sort((a, b) => (TYPE_ORDER[a.type] ?? 3) - (TYPE_ORDER[b.type] ?? 3))
        .map((slot) => ({
          course,
          slot,
          options: course.slots.filter((s) => s.type === slot.type && s.slotId !== slot.slotId),
        })),
    }))
    .filter((g) => g.rows.length > 0);

  async function run(action, successText) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await action();
      setMessage(successText(data));
      if (onChange) onChange({ ...session, schedule: data.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Req 77
  function handleChange(row) {
    const toSlotId = choice[row.slot.slotId];
    if (!toSlotId) return;
    run(
      () =>
        api.patch(
          `/slot-edit/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(row.course.courseId)}`,
          { fromSlotId: row.slot.slotId, toSlotId, version }
        ),
      (data) => `${row.course.courseCode}: ${data.message}.`
    );
  }

  // Req 78 - remove the slot and free its seat.
  async function handleRemove(row) {
    const label = `${row.course.courseCode} ${typeName(row.slot.type)} group ${row.slot.groupNumber}`;
    if (!(await confirmDialog(`Remove ${label} from this draft? Its seat will be freed for other students.`, { title: 'Remove slot', confirmLabel: 'Remove' }))) return;
    run(
      () =>
        api.delete(
          `/slot-edit/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(row.course.courseId)}` +
            `/slots/${encodeURIComponent(row.slot.slotId)}?version=${encodeURIComponent(version)}`
        ),
      (data) => `${row.course.courseCode}: ${data.message}.`
    );
  }

  return (
    <section>
      <h2>Change or remove assigned slots</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#067647' }}>{message}</p>}

      <div style={panel}>
        {loading && groups.length === 0 && <p style={{ margin: 0 }}>Loading assigned slots...</p>}
        {!loading && groups.length === 0 && (
          <p style={{ margin: 0, color: 'var(--muted)' }}>
            No slots are assigned yet. Use the <strong>Assign</strong> buttons above, then change or remove them here.
          </p>
        )}

        {groups.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  {['Type', 'Assigned group', 'Change to', ''].map((h) => (
                    <th key={h} style={cell}>{h}</th>
                  ))}
                </tr>
              </thead>
              {groups.map(({ course, rows }) => (
                <tbody key={course.courseId}>
                  <tr>
                    <td colSpan={4} style={band}>
                      {course.courseCode}{course.courseName ? ` - ${course.courseName}` : ''}
                    </td>
                  </tr>
                  {rows.map((row) => {
                    const picked = choice[row.slot.slotId] || '';
                    return (
                      <tr key={row.slot.slotId}>
                        <td style={{ ...cell, width: 90 }}>{typeName(row.slot.type)}</td>
                        <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                          <Badge colors={GREEN}>Group {row.slot.groupNumber}</Badge>{' '}
                          <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                            {timeText(row.slot)}{row.slot.room ? ` · ${row.slot.room}` : ''}
                          </span>
                        </td>
                        <td style={cell}>
                          {row.options.length === 0 ? (
                            <small style={{ color: 'var(--muted)' }}>No other {row.slot.type} groups</small>
                          ) : (
                            <select
                              value={picked}
                              onChange={(e) => setChoice((c) => ({ ...c, [row.slot.slotId]: e.target.value }))}
                              disabled={busy}
                              style={{ ...control, width: '100%', minWidth: 260 }}
                              aria-label={`New ${row.slot.type} group for ${row.course.courseCode}`}
                            >
                              <option value="">Choose another group...</option>
                              {row.options.map((o) => (
                                <option key={o.slotId} value={o.slotId} disabled={o.remainingCapacity <= 0}>
                                  Group {o.groupNumber} · {timeText(o)} · {o.room} ·{' '}
                                  {o.remainingCapacity <= 0 ? 'Full' : `${o.remainingCapacity} seats left`}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <ActionButton
                            variant={picked ? 'primary' : undefined}
                            onClick={() => handleChange(row)}
                            disabled={busy || !picked}
                            aria-label={`Change ${typeName(row.slot.type)} group ${row.slot.groupNumber} for ${row.course.courseCode}`}
                          >
                            Change
                          </ActionButton>{' '}
                          <ActionButton
                            variant="danger"
                            onClick={() => handleRemove(row)}
                            disabled={busy}
                            aria-label={`Remove ${typeName(row.slot.type)} group ${row.slot.groupNumber} for ${row.course.courseCode}`}
                          >
                            Remove
                          </ActionButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}

        <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted)' }}>
          A new group must not overlap the student's other slots; its seat is taken before the old one is released.
          Removing a slot frees its seat for other students.
        </p>
      </div>
    </section>
  );
}
