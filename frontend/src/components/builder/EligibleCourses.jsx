import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { COURSE_TYPES } from '../CourseForm';

// Same table look as SlotList / Courses.
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'middle' };
const panel = { background: 'var(--card)', padding: 10, borderRadius: 6, marginBottom: 8 };
const TYPE_LABELS = Object.fromEntries(COURSE_TYPES.map((t) => [t.value, t.label]));

// Owner: M6 | Req 70 - other courses the advising student may take in the draft's term.
export default function EligibleCourses({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    setLoading(true);
    api
      .get(`/eligible-courses/${encodeURIComponent(scheduleId)}`)
      .then((data) => {
        if (!cancelled) setCourses(data.courses || []);
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  async function handleAdd(course) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await api.post(`/draft-courses/${encodeURIComponent(scheduleId)}/courses`, {
        courseId: course._id,
        version,
      });
      setMessage(data.message);
      if (onChange) onChange({ ...session, schedule: data.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Eligible courses</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#067647' }}>{message}</p>}

      <div style={panel}>
        {loading && <p>Loading eligible courses...</p>}
        {!loading && courses.length === 0 && <p>No other eligible courses for this term.</p>}

        {!loading && courses.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <p style={{ fontSize: 14, marginTop: 0 }}>
              {courses.length} course{courses.length === 1 ? '' : 's'} available
            </p>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  {['Code', 'Name', 'Credit hours', 'Type', 'Semester', 'Prerequisites', ''].map((h) => (
                    <th key={h} style={cell}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c._id}>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}><strong>{c.code}</strong></td>
                    <td style={cell}>{c.name}</td>
                    <td style={cell}>{c.creditHours}</td>
                    <td style={cell}>{TYPE_LABELS[c.type] || c.type}</td>
                    <td style={cell}>{c.recommendedSemester ?? '-'}</td>
                    <td style={cell}>{c.prerequisites.length ? c.prerequisites.join(', ') : 'None'}</td>
                    <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" onClick={() => handleAdd(c)} disabled={busy}>
                        Add to draft
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p style={{ marginBottom: 0 }}>
          <small>Completed courses, courses with unmet prerequisites and courses not offered this season are not listed.</small>
        </p>
      </div>
    </section>
  );
}
