import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Owner: M4 - req 60. Slot in ScheduleBuilder: <BachelorProject session={session} onChange={setSession} />
export default function BachelorProject({ session, onChange }) {
  const studentId = session.student.studentId;
  const version = session.schedule ? session.schedule.version : null;
  const url = `/advising-info/${encodeURIComponent(studentId)}/bachelor-project`;

  const [info, setInfo] = useState(null);
  const [season, setSeason] = useState('Winter');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Reload when the draft changes (the version moves), so the course counts stay current.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get(url)
      .then((data) => {
        if (cancelled) return;
        setInfo(data);
        if (data.project) setSeason(data.project.season);
        setError('');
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
  }, [url, version]);

  async function save() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const data = await api.put(url, { season });
      setMessage(data.message);
      if (onChange) {
        onChange({ ...session, schedule: { ...session.schedule, version: data.version } });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading && !info) return <p>Loading bachelor project...</p>;
  if (!info) return error ? <p role="alert">{error}</p> : null;

  return (
    <section>
      <h2>Bachelor project</h2>

      {!info.eligible && (
        <div>
          <p>Not eligible for the bachelor project.</p>
          <ul>
            {info.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {info.eligible && (
        <div>
          <p>{info.project ? `Bachelor project added for ${info.project.season}.` : 'Eligible. No bachelor project added yet.'}</p>
          <label>
            Taken in{' '}
            <select value={season} onChange={(e) => setSeason(e.target.value)}>
              <option value="Winter">Winter</option>
              <option value="Spring">Spring</option>
            </select>
          </label>{' '}
          <button type="button" onClick={save} disabled={saving}>
            {info.project ? 'Change season' : 'Add bachelor project'}
          </button>
        </div>
      )}

      {info.project && info.courseCheck && (
        <div>
          <p>
            With the project: up to 4 courses (at most 2 core and 2 humanities). On this draft: {info.courseCheck.core} core,{' '}
            {info.courseCheck.humanities} humanities.
          </p>
          {info.courseCheck.errors.length > 0 && (
            <ul>
              {info.courseCheck.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {message && <p>{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}