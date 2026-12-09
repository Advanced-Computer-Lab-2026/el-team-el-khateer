import { useEffect, useState } from 'react';
import { api } from '../../api/client';

const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'middle' };
const panel = { background: 'var(--card)', padding: 10, borderRadius: 6, marginBottom: 8 };
// Same colours as the ScheduleStatus / Offerings badges.
const GREEN = { background: '#d1fadf', color: '#067647' };
const RED = { background: '#fee4e2', color: '#b42318' };
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };
const TYPES = ['lecture', 'tutorial', 'lab'];

function typeName(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function Badge({ colors, children }) {
  return (
    <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>
      {children}
    </span>
  );
}

// Assign / Assigned toggle. Same size for every state so the column stays lined up.
function AssignButton({ slot, disabled, onClick, label }) {
  const full = !slot.selected && slot.remainingCapacity <= 0;
  const style = {
    minWidth: 104,
    padding: '4px 12px',
    borderRadius: 6,
    fontSize: 13,
    border: '1px solid var(--border-strong)',
    background: 'var(--card)',
    color: 'var(--ink)',
    cursor: disabled || full ? 'not-allowed' : 'pointer',
    ...(slot.selected && { background: '#067647', borderColor: '#067647', color: '#fff' }),
    ...(full && { background: 'var(--surface-2)', color: 'var(--muted)' }),
    opacity: disabled ? 0.6 : 1,
  };
  return (
    <button
      type="button"
      style={style}
      onClick={onClick}
      disabled={disabled || full}
      aria-pressed={slot.selected}
      aria-label={label}
      title={slot.selected ? 'Click to unassign' : undefined}
    >
      {full ? 'Full' : slot.selected ? '✓ Assigned' : 'Assign'}
    </button>
  );
}

export default function SlotList({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [assignmentError, setAssignmentError] = useState('');
  const [message, setMessage] = useState('');
  const [busyCourseId, setBusyCourseId] = useState('');

  useEffect(() => {
    if (!scheduleId) {
      setCourses([]);
      return undefined;
    }

    let cancelled = false;
    async function loadSlots() {
      setLoading(true);
      setError('');
      try {
        const data = await api.get(`/schedule-slots/${encodeURIComponent(scheduleId)}`);
        if (!cancelled) setCourses(data.courses || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadSlots();
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  function overlaps(a, b) {
    return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
  }

  async function toggleSlot(course, slot, checked) {
    setAssignmentError('');
    setMessage('');

    const current = courses.find((item) => item.courseId === course.courseId) || course;
    let nextSlots = current.slots.filter((item) => item.selected);
    if (checked) {
      // A course can have one lecture, one tutorial, and one lab group.
      nextSlots = nextSlots.filter((item) => item.type !== slot.type);
      nextSlots.push(slot);
    } else {
      nextSlots = nextSlots.filter((item) => item.slotId !== slot.slotId);
    }

    const otherSelected = courses
      .filter((item) => item.courseId !== course.courseId)
      .flatMap((item) => item.slots.filter((candidate) => candidate.selected));
    const conflict = [...otherSelected, ...nextSlots].find((candidate, index, all) =>
      all.slice(index + 1).some((other) => overlaps(candidate, other))
    );
    if (conflict) {
      setAssignmentError(`That choice overlaps another selected slot on ${conflict.day}. Change the other course's slot first.`);
      return;
    }

    setBusyCourseId(course.courseId);
    try {
      const data = await api.put(
        `/schedule-slots/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(course.courseId)}`,
        { slotIds: nextSlots.map((item) => item.slotId), version }
      );
      setMessage(data.message || 'Slots assigned.');
      if (onChange && data.schedule) onChange({ ...session, schedule: data.schedule });
      const refreshed = await api.get(`/schedule-slots/${encodeURIComponent(scheduleId)}`);
      setCourses(refreshed.courses || []);
    } catch (err) {
      setAssignmentError(err.message);
    } finally {
      setBusyCourseId('');
    }
  }

  return (
    <section>
      <h2>Available lecture, tutorial and lab slots</h2>
      {loading && courses.length === 0 && <p>Loading available slots...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {assignmentError && <p role="alert" style={{ color: '#b42318' }}>{assignmentError}</p>}
      {message && <p role="status" style={{ color: '#067647' }}>{message}</p>}
      {!loading && !error && courses.length === 0 && (
        <p>Add a course to this draft to see its available slots.</p>
      )}

      {!error && courses.map((course) => {
        const assigned = course.slots.filter((s) => s.selected);
        const types = TYPES.filter((t) => course.slots.some((s) => s.type === t));
        return (
          <div key={course.courseId} style={panel}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>
                {course.courseCode}{course.courseName ? ` - ${course.courseName}` : ''}
                {course.creditHours != null && <small style={{ fontWeight: 'normal', color: 'var(--muted)' }}> ({course.creditHours} CH)</small>}
              </h3>
              {course.offeringAvailable && types.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {types.map((t) => {
                    const chosen = assigned.find((s) => s.type === t);
                    return (
                      <Badge key={t} colors={chosen ? GREEN : GREY}>
                        {typeName(t)}: {chosen ? `group ${chosen.groupNumber}` : 'not assigned'}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>

            {course.offeringAvailable && course.slots.length > 0 ? (
              <div style={{ overflowX: 'auto', marginTop: 6 }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      {['Group', 'Day', 'Time', 'Room', 'Seats left', ''].map((heading) => (
                        <th key={heading} style={cell}>{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  {types.map((type) => (
                    <tbody key={type}>
                      <tr>
                        <td colSpan={6} style={{ ...cell, background: 'var(--surface-2)', fontWeight: 600, fontSize: 13, color: 'var(--ink-2)' }}>
                          {typeName(type)}
                        </td>
                      </tr>
                      {course.slots.filter((slot) => slot.type === type).map((slot) => (
                        <tr key={slot.slotId} style={slot.selected ? { background: '#f3fdf6' } : undefined}>
                          <td style={cell}>Group {slot.groupNumber}</td>
                          <td style={cell}>{slot.day}</td>
                          <td style={{ ...cell, whiteSpace: 'nowrap' }}>{slot.startTime} - {slot.endTime}</td>
                          <td style={cell}>{slot.room || '-'}</td>
                          <td style={cell}>
                            <Badge colors={slot.remainingCapacity <= 0 ? RED : GREEN}>
                              {slot.remainingCapacity <= 0 ? 'Full' : `${slot.remainingCapacity} / ${slot.maxCapacity}`}
                            </Badge>
                          </td>
                          <td style={{ ...cell, textAlign: 'right' }}>
                            <AssignButton
                              slot={slot}
                              disabled={busyCourseId === course.courseId}
                              onClick={() => toggleSlot(course, slot, !slot.selected)}
                              label={`${slot.selected ? 'Unassign' : 'Assign'} ${typeName(slot.type)} group ${slot.groupNumber} for ${course.courseCode}`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            ) : (
              <p>No published offering is available for this course in the draft term.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
