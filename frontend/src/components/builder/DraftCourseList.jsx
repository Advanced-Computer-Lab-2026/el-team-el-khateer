import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { confirmDialog } from '../confirmDialog';

// Owner: M5 | Reqs 71, 72, 74 - the courses on the open draft.
export default function DraftCourseList({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [courses, setCourses] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    api
      .get(`/draft-courses/${encodeURIComponent(scheduleId)}`)
      .then((data) => {
        if (cancelled) return;
        setCourses(data.schedule.courses || []);
        setUpdatedAt(data.schedule.updatedAt || null);
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  function applyResult(data) {
    setMessage(data.message);
    setCourses(data.schedule.courses || []);
    setUpdatedAt(data.schedule.updatedAt || null);
    if (onChange) onChange({ ...session, schedule: data.schedule });
  }

  async function run(action) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      applyResult(await action());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const base = `/draft-courses/${encodeURIComponent(scheduleId)}`;

  function handleAdd(e) {
    e.preventDefault();
    run(async () => {
      const data = await api.post(`${base}/courses`, { courseCode: code, version });
      setCode('');
      return data;
    });
  }

  async function handleRemove(entry) {
    if (!(await confirmDialog(`Remove ${entry.course.code} from this draft?`, { title: 'Remove course', confirmLabel: 'Remove' }))) return;
    run(() => api.delete(`${base}/courses/${encodeURIComponent(entry.course._id)}`));
  }

  function handleSave() {
    run(() => api.put(`${base}/save`, { version }));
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

      <p>
        <button type="button" onClick={handleSave} disabled={busy}>Save draft</button>{' '}
        {updatedAt && <small>Last saved: {new Date(updatedAt).toLocaleString()}</small>}
      </p>
      <p><small>The draft stays open. You can leave and continue editing it later.</small></p>
    </section>
  );
}