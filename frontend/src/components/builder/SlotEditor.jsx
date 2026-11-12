import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Same table look as SlotList / Courses, same badge look as ScheduleStatus / Offerings.
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e4e7eb', verticalAlign: 'middle' };
const panel = { background: '#fff', padding: 16, borderRadius: 6, marginBottom: 16 };
const GREY = { background: '#e4e7eb', color: '#3e4c59' };

const typeName = (type) => type.charAt(0).toUpperCase() + type.slice(1);
const timeText = (s) => `${s.day} ${s.startTime} - ${s.endTime}`;

function Badge({ children }) {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...GREY }}>{children}</span>;
}

// Owner: M6 | Req 77 - change an assigned lecture, tutorial or lab slot to another group of the same type.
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

  // One row per assigned slot, with the other groups of the same type as options.
  const rows = courses.flatMap((course) =>
    course.slots
      .filter((slot) => slot.selected)
      .map((slot) => ({
        course,
        slot,
        options: course.slots.filter((s) => s.type === slot.type && s.slotId !== slot.slotId),
      }))
  );

  async function handleChange(row) {
    const toSlotId = choice[row.slot.slotId];
    if (!toSlotId) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await api.patch(
        `/slot-edit/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(row.course.courseId)}`,
        { fromSlotId: row.slot.slotId, toSlotId, version }
      );
      setMessage(`${row.course.courseCode}: ${data.message}.`);
      if (onChange) onChange({ ...session, schedule: data.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Change assigned slots</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#067647' }}>{message}</p>}

      <div style={panel}>
        {loading && rows.length === 0 && <p>Loading assigned slots...</p>}
        {!loading && rows.length === 0 && <p>No slots are assigned yet. Assign slots above, then change them here.</p>}

        {rows.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  {['Course', 'Type', 'Current group', 'Change to', ''].map((h) => (
                    <th key={h} style={cell}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.slot.slotId}>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}><strong>{row.course.courseCode}</strong></td>
                    <td style={cell}>{typeName(row.slot.type)}</td>
                    <td style={cell}>
                      Group {row.slot.groupNumber} <Badge>{timeText(row.slot)}</Badge>
                    </td>
                    <td style={cell}>
                      {row.options.length === 0 ? (
                        <small>No other {row.slot.type} groups</small>
                      ) : (
                        <select
                          value={choice[row.slot.slotId] || ''}
                          onChange={(e) => setChoice((c) => ({ ...c, [row.slot.slotId]: e.target.value }))}
                          disabled={busy}
                          style={{ width: '100%', minWidth: 260 }}
                          aria-label={`New ${row.slot.type} group for ${row.course.courseCode}`}
                        >
                          <option value="">Choose a group...</option>
                          {row.options.map((o) => (
                            <option key={o.slotId} value={o.slotId} disabled={o.remainingCapacity <= 0}>
                              Group {o.groupNumber} - {timeText(o)} - {o.room} -{' '}
                              {o.remainingCapacity <= 0 ? 'Full' : `${o.remainingCapacity} seats left`}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => handleChange(row)}
                        disabled={busy || !choice[row.slot.slotId]}
                      >
                        Change
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p style={{ marginBottom: 0 }}>
          <small>The new group must not overlap the student's other slots. Its seat is taken before the old one is released.</small>
        </p>
      </div>
    </section>
  );
}
