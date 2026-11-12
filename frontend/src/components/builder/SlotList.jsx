import { useEffect, useState } from 'react';
import { api } from '../../api/client';

const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e4e7eb' };
const panel = { background: '#fff', padding: 16, borderRadius: 6, marginBottom: 16 };

function typeName(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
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
      {loading && <p>Loading available slots...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {assignmentError && <p role="alert" style={{ color: '#b42318' }}>{assignmentError}</p>}
      {message && <p role="status" style={{ color: 'green' }}>{message}</p>}
      {!loading && !error && courses.length === 0 && (
        <p>Add a course to this draft to see its available slots.</p>
      )}

      {!loading && !error && courses.map((course) => (
        <div key={course.courseId} style={panel}>
          <h3>{course.courseCode}{course.courseName ? ` - ${course.courseName}` : ''}</h3>
          {course.offeringAvailable && course.slots.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    {['Type', 'Group', 'Day', 'Time', 'Room', 'Remaining capacity', 'Assign'].map((heading) => (
                      <th key={heading} style={cell}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {course.slots.map((slot) => (
                    <tr key={slot.slotId}>
                      <td style={cell}>{typeName(slot.type)}</td>
                      <td style={cell}>{slot.groupNumber}</td>
                      <td style={cell}>{slot.day}</td>
                      <td style={cell}>{slot.startTime} - {slot.endTime}</td>
                      <td style={cell}>{slot.room || '-'}</td>
                      <td style={cell}>
                        {slot.remainingCapacity} / {slot.maxCapacity}
                        {slot.remainingCapacity === 0 ? ' (Full)' : ' available'}
                      </td>
                      <td style={cell}>
                        <label>
                          <input
                            type="checkbox"
                            checked={slot.selected}
                            disabled={busyCourseId === course.courseId || (!slot.selected && slot.remainingCapacity <= 0)}
                            onChange={(event) => toggleSlot(course, slot, event.target.checked)}
                            aria-label={`${slot.selected ? 'Unassign' : 'Assign'} ${typeName(slot.type)} group ${slot.groupNumber} for ${course.courseCode}`}
                          />{' '}
                          {slot.selected ? 'Assigned' : 'Assign'}
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No published offering is available for this course in the draft term.</p>
          )}
        </div>
      ))}
    </section>
  );
}
