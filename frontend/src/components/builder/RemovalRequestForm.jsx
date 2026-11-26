import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

// Owner: M10 | Req 64 - the advisor requests the removal of a mandatory course and gives the reason.
// Coordinators see the requests made for this student this term (they decide them in reqs 65-69).
const REASON_LABELS = {
  first_makeup: 'Incorrect designation: first makeup not taken yet',
  second_makeup: 'Incorrect designation: eligible for a second makeup',
  over_157_hours: 'Deferral: completed more than 157 hours',
  restricted_pair: 'Deferral: restricted pair of CS, Math or Physics courses in the same term',
};
const STATUS_COLORS = { pending: '#b54708', approved: 'green', rejected: '#b42318' };

export default function RemovalRequestForm({ session }) {
  const { user } = useAuth();
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const isAdvisor = user?.role === 'advisor';

  const [data, setData] = useState(null); // { courses, requests }
  const [courseId, setCourseId] = useState('');
  const [reasonType, setReasonType] = useState('');
  const [pairedCourseId, setPairedCourseId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    api
      .get(`/mandatory-removals/schedule/${encodeURIComponent(scheduleId)}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version, reloadKey]);

  if (!scheduleId) return null;
  if (!data) {
    return (
      <section>
        <h2>Mandatory-course removal requests</h2>
        {error ? <p role="alert" style={{ color: '#b42318' }}>{error}</p> : <p>Loading...</p>}
      </section>
    );
  }

  const pendingCourses = new Set(data.requests.filter((r) => r.status === 'pending').map((r) => String(r.course)));
  const course = data.courses.find((c) => c._id === courseId);

  function pickCourse(id) {
    setCourseId(id);
    setReasonType('');
    setPairedCourseId('');
    setError('');
    setMessage('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await api.post('/mandatory-removals', {
        scheduleId,
        courseId,
        reasonType,
        pairedCourseId: reasonType === 'restricted_pair' ? pairedCourseId : undefined,
        note,
      });
      setMessage(result.message);
      setCourseId('');
      setReasonType('');
      setPairedCourseId('');
      setNote('');
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const canSubmit =
    course && reasonType && note.trim() && (reasonType !== 'restricted_pair' || pairedCourseId) && !busy;

  return (
    <section>
      <h2>Mandatory-course removal requests</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      {isAdvisor && (
        data.courses.length === 0 ? (
          <p>This student has no mandatory courses.</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <p>
              <label>
                Mandatory course{' '}
                <select value={courseId} onChange={(e) => pickCourse(e.target.value)} aria-label="Mandatory course">
                  <option value="">Select a course</option>
                  {data.courses.map((c) => (
                    <option key={c._id} value={c._id} disabled={pendingCourses.has(c._id)}>
                      {c.code} - {c.name} ({c.reason === 'failed' ? 'failed' : 'unattended'})
                      {pendingCourses.has(c._id) ? ' - request pending' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </p>

            {course && (
              <>
                <fieldset>
                  <legend>Reason</legend>
                  {Object.entries(REASON_LABELS).map(([type, label]) => {
                    const check = course.reasons[type];
                    return (
                      <label key={type} style={{ display: 'block', marginBottom: 6, opacity: check.allowed ? 1 : 0.6 }}>
                        <input
                          type="radio"
                          name="reasonType"
                          value={type}
                          checked={reasonType === type}
                          disabled={!check.allowed}
                          onChange={() => setReasonType(type)}
                        />{' '}
                        {label} <small>({check.detail})</small>
                      </label>
                    );
                  })}
                </fieldset>

                {reasonType === 'restricted_pair' && (
                  <p>
                    <label>
                      Taken in the same term with{' '}
                      <select value={pairedCourseId} onChange={(e) => setPairedCourseId(e.target.value)}>
                        <option value="">Select a course</option>
                        {course.pairOptions.map((c) => (
                          <option key={c._id} value={c._id}>{c.code} - {c.name}</option>
                        ))}
                      </select>
                    </label>
                  </p>
                )}

                <p>
                  <label>
                    Explanation
                    <br />
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={3}
                      cols={60}
                      maxLength={1000}
                      placeholder="Why should this course not be mandatory?"
                    />
                  </label>
                </p>
                <button type="submit" disabled={!canSubmit}>Request removal</button>
              </>
            )}
          </form>
        )
      )}

      <h3>Requests this term</h3>
      {data.requests.length === 0 ? (
        <p>No removal requests for this student this term.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Course</th>
              <th>Reason</th>
              <th>Explanation</th>
              <th>Requested by</th>
              <th>Date</th>
              <th>Status</th>
              <th>Response</th>
            </tr>
          </thead>
          <tbody>
            {data.requests.map((r) => (
              <tr key={r._id}>
                <td>{r.courseCode}</td>
                <td>
                  {REASON_LABELS[r.reasonType]}
                  {r.pairedCourseCode ? ` (with ${r.pairedCourseCode})` : ''}
                </td>
                <td>{r.note}</td>
                <td>{r.advisor?.fullName || '-'}</td>
                <td>{new Date(r.createdAt).toLocaleString()}</td>
                <td style={{ color: STATUS_COLORS[r.status] }}>{r.status}</td>
                <td>{r.responseNote || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
