import { useEffect, useState } from 'react';
import { api } from '../../api/client';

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
      {message && <p style={{ color: 'green' }}>{message}</p>}
      {loading && <p>Loading eligible courses...</p>}

      {!loading && courses.length === 0 ? (
        <p>No other eligible courses for this term.</p>
      ) : (
        <ul>
          {courses.map((c) => (
            <li key={c._id}>
              {c.code} - {c.name} ({c.creditHours} CH)
              {c.recommendedSemester ? ` - semester ${c.recommendedSemester}` : ''}{' '}
              <button type="button" onClick={() => handleAdd(c)} disabled={busy}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
      <p><small>Completed courses, courses with unmet prerequisites and courses not offered this season are not listed.</small></p>
    </section>
  );
}
