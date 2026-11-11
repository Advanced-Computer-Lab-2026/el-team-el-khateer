import { useEffect, useState } from 'react';
import { api } from '../../api/client';

const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e4e7eb' };
const panel = { background: '#fff', padding: 16, borderRadius: 6, marginBottom: 16 };

function typeName(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export default function SlotList({ session }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  return (
    <section>
      <h2>Available lecture, tutorial and lab slots</h2>
      {loading && <p>Loading available slots...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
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
                    {['Type', 'Group', 'Day', 'Time', 'Room', 'Remaining capacity', 'Selection'].map((heading) => (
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
                      <td style={cell}>{slot.selected ? 'Selected' : 'Not selected'}</td>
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
