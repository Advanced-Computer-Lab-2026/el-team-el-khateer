import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import ScheduleStatus from '../schedule/ScheduleStatus';

// Owner: M1 | Req 80 - mark a completed and valid draft as Ready for Student Review.
//             Req 81 - process (finalize) a review-ready schedule.
//             Req 82 - reopen a processed schedule with a required reason (back to Draft).
const panel = { background: '#fff', padding: 16, borderRadius: 6, marginBottom: 16 };

export default function ScheduleActions({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [info, setInfo] = useState(null); // { status, statusLabel, canMarkReady, blockers, readyAt }
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    api
      .get(`/schedule-lifecycle/${encodeURIComponent(scheduleId)}`)
      .then((d) => !cancelled && setInfo(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  async function markReady() {
    if (!window.confirm('Mark this schedule as Ready for Student Review? The student will be able to view it, and the draft can no longer be edited.')) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await api.post(`/schedule-lifecycle/${encodeURIComponent(scheduleId)}/ready`, { version });
      setMessage(result.message);
      if (onChange) onChange({ ...session, schedule: result.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function processSchedule() {
    if (!window.confirm('Process this schedule? It becomes final: the student can view and download it, but can no longer request pre-processing slot changes.')) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await api.post(`/schedule-lifecycle/${encodeURIComponent(scheduleId)}/process`, { version });
      setMessage(result.message);
      if (onChange) onChange({ ...session, schedule: result.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reopenSchedule() {
    if (!window.confirm('Reopen this schedule? It goes back to Draft and is hidden from the student until it is marked Ready for Student Review again.')) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await api.post(`/schedule-lifecycle/${encodeURIComponent(scheduleId)}/reopen`, { reason, version });
      setMessage(result.message);
      setReason('');
      if (onChange) onChange({ ...session, schedule: result.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={panel}>
      <h2 style={{ marginTop: 0 }}>Schedule actions</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      {!info ? (
        <p>Loading...</p>
      ) : (
        <>
          <p>
            Status: <ScheduleStatus status={info.status} label={info.statusLabel} />
            {info.readyAt && info.status === 'ready_for_review' && (
              <small> since {new Date(info.readyAt).toLocaleString()}</small>
            )}
          </p>

          {info.status === 'draft' && (
            <>
              {info.blockers.length > 0 && (
                <ul style={{ color: '#b54708' }}>
                  {info.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={markReady} disabled={busy || !info.canMarkReady}>
                Mark Ready for Student Review
              </button>
              <p>
                <small>
                  Allowed only when every required course and lecture, tutorial and lab slot is assigned and no
                  validation issue remains. The student then gets read-only access to the schedule.
                </small>
              </p>
            </>
          )}

          {info.status === 'ready_for_review' && (
            <>
              <p>
                <small>
                  The student can view this schedule (read-only) and submit slot-change requests before it is processed.
                </small>
              </p>
              {info.processBlockers.length > 0 && (
                <ul style={{ color: '#b54708' }}>
                  {info.processBlockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={processSchedule} disabled={busy || !info.canProcess}>
                Process schedule
              </button>
              <p>
                <small>
                  Blocked while a slot-change request is pending or an approval or payment choice is unresolved.
                </small>
              </p>
            </>
          )}

          {info.status === 'processed' && (
            <>
              <p>
                <small>
                  Final{info.processedAt ? ` since ${new Date(info.processedAt).toLocaleString()}` : ''}. The student can
                  view and download it, but can no longer request pre-processing slot changes.
                </small>
              </p>
              <label>
                Reason for reopening (required)
                <br />
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  style={{ width: '100%' }}
                  placeholder="Why does this schedule need to change?"
                />
              </label>
              <p>
                <button type="button" onClick={reopenSchedule} disabled={busy || !reason.trim()}>
                  Reopen schedule
                </button>
              </p>
              <p>
                <small>
                  Reopening returns the schedule to Draft and hides it from the student until it is completed, validated
                  and marked Ready for Student Review again.
                </small>
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
