import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Owner: M5 | Reqs 71, 72, 74 - the courses on the open draft.
export default function DraftCourseList({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    api
      .get(`/draft-courses/${encodeURIComponent(scheduleId)}`)
      .then((data) => !cancelled && setCourses(data.schedule.courses || []))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  function applyResult(data) {
    setMessage(data.message);
    setCourses(data.schedule.courses || []);
    if (onChange) onChange({ ...session, schedule: data.schedule });
  }

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await api.post(`/draft-courses/${encodeURIComponent(scheduleId)}/courses`, {
        courseCode: code,
        version,
      });
      setCode('');
      applyResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(entry) {
    if (!window.confirm(`Remove ${entry.course.code} from this draft?`)) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const data = await api.delete(
        `/draft-courses/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(entry.course._id)}`
      );
      applyResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Draft courses</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      <form onSubmit={handleAdd}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Course code, e.g. CSEN 701"
          aria-label="Course code"
        />{' '}
        <button type="submit" disabled={busy || !code.trim()}>Add course</button>
      </form>

      {courses.length === 0 ? (
        <p>No courses in this draft yet.</p>
      ) : (
        <ul>
          {courses.map((c) => (
            <li key={c.course._id}>
              {c.course.code} - {c.course.name} ({c.course.creditHours} CH){c.mandatory ? ' - mandatory' : ''}{' '}
              {!c.mandatory && (
                <button type="button" onClick={() => handleRemove(c)} disabled={busy}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}