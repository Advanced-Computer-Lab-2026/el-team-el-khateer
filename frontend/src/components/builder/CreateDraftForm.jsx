import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import PreferencesPanel from '../PreferencesPanel';

// Owner: M8 | Req 62 - create an open draft schedule for an advising student.
// Shows the student's submitted preferences (optional) while the draft is created.
export default function CreateDraftForm({ studentId, onLoaded }) {
  const [info, setInfo] = useState(null); // { student, term, schedule }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await api.get(`/advising-schedules/student/${encodeURIComponent(studentId)}`);
        if (cancelled) return;
        setInfo(data);
        if (onLoaded) onLoaded(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, reloadKey]);

  async function handleCreate() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api.post('/advising-schedules', {
        studentId: info.student.id,
        termId: info.term._id,
      });
      setMessage('Open draft created.');
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!studentId) return <p>No student selected.</p>;
  if (loading && !info) return <p>Loading student...</p>;

  const schedule = info && info.schedule;

  return (
    <div>
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      {info && (
        <div>
          <p>
            <strong>{info.student.fullName}</strong> ({info.student.studentId}) - {info.student.major},
            semester {info.student.currentSemester}
          </p>
          <p>Term: {info.term.season} {info.term.academicYear}</p>

          {schedule ? (
            <p>
              Schedule status: <strong>{schedule.status}</strong> (version {schedule.version})
            </p>
          ) : (
            <button type="button" onClick={handleCreate} disabled={busy}>
              Create open draft
            </button>
          )}

          <PreferencesPanel studentId={info.student.id} />
        </div>
      )}
    </div>
  );
}