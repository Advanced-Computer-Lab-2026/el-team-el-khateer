import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';

// Owner: M3 - requirement 108. An advisor requests an exit exam for one of their advising students who has
// exactly one remaining failed course that cannot be repeated before graduation.
// Opened at /exit-exam-request/:studentId from Student Details (only the student's own advisor sees the button).
// The server checks every rule again; this page only shows what the server says.
const MAX_REASON = 1000;

const STATUS_LABELS = { pending: 'Pending Coordinator Decision', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS = { pending: '#b26a00', approved: 'green', rejected: 'crimson' };

const formatDate = (value) => (value ? new Date(value).toLocaleString() : '—');

export default function ExitExamRequest() {
  const { studentId } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0); // increase to load the page data again

  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .get(`/exit-exams/student/${encodeURIComponent(studentId)}/options`)
      .then((d) => active && setData(d))
      .catch((err) => active && setLoadError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId, reload]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!reason.trim()) {
      setError('Please explain why the course cannot be placed in the next Winter, Spring or Summer term.');
      return;
    }
    setBusy(true);
    try {
      const created = await api.post('/exit-exams', {
        studentId: data.student._id,
        courseId: data.failedCourses[0]._id,
        reason,
      });
      setSuccess(`Exit-exam request for ${created.courseCode} sent to the coordinator.`);
      setReason('');
      setReload((n) => n + 1); // show the new request in the list below
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <button
      type="button"
      onClick={() => navigate(`/students/${encodeURIComponent(studentId)}`)}
      style={{ marginBottom: '0.5rem' }}
    >
      ← Back to student details
    </button>
  );

  if (loading && !data) return <p>Loading...</p>;
  if (loadError) {
    return (
      <div>
        {back}
        <h1>Request exit exam</h1>
        <p role="alert" style={{ color: 'crimson' }}>{loadError}</p>
      </div>
    );
  }

  const { student, failedCourses, canRequest, problem, requests } = data;
  const course = failedCourses.length === 1 ? failedCourses[0] : null;

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>Request exit exam</h1>

      <p>
        <strong>{student.fullName}</strong> ({student.studentId}) - {student.major}, semester {student.currentSemester}
      </p>
      <p>
        <small>
          An exit exam can be requested when the student has exactly one remaining failed course that cannot be
          repeated before graduation. The coordinator approves or rejects the request.
        </small>
      </p>

      <h2>Remaining failed courses</h2>
      {failedCourses.length === 0 ? (
        <p>None.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '0.5rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
              <th>Course</th>
              <th>Name</th>
              <th>Credit hours</th>
              <th>Offered in</th>
              <th>Final grade</th>
            </tr>
          </thead>
          <tbody>
            {failedCourses.map((c) => (
              <tr key={c._id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td>{c.code}</td>
                <td>{c.name}</td>
                <td>{c.creditHours}</td>
                <td>{c.offeringSeasons.join(', ') || '—'}</td>
                <td>{c.failedGrade}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {success && <p role="status" style={{ color: 'green' }}>{success}</p>}

      {canRequest && course ? (
        <form onSubmit={handleSubmit}>
          <h2>New request for {course.code}</h2>
          <label htmlFor="exit-exam-reason" style={{ display: 'block', marginBottom: '0.25rem' }}>
            Why can't {course.code} be placed in the next Winter, Spring or Summer term?
          </label>
          <textarea
            id="exit-exam-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={MAX_REASON}
            rows={5}
            style={{ width: '100%' }}
            required
          />
          <div>
            <small>
              {reason.length}/{MAX_REASON}
            </small>
          </div>
          {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
          <button type="submit" disabled={busy || !reason.trim()} style={{ marginTop: '0.3rem' }}>
            {busy ? 'Sending...' : 'Send request to coordinator'}
          </button>
        </form>
      ) : (
        problem && !success && <p role="alert" style={{ color: 'crimson' }}>{problem}</p>
      )}

      <h2 style={{ marginTop: '0.9rem' }}>Exit-exam requests for this student</h2>
      {requests.length === 0 ? (
        <p>No exit-exam requests yet.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
              <th>Requested</th>
              <th>Course</th>
              <th>Reason</th>
              <th>Requested by</th>
              <th>Status</th>
              <th>Coordinator response</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r._id} style={{ borderBottom: '1px solid var(--border)', verticalAlign: 'top' }}>
                <td>{formatDate(r.createdAt)}</td>
                <td>
                  {r.courseCode} - {r.courseName}
                </td>
                <td style={{ whiteSpace: 'pre-wrap' }}>{r.reason}</td>
                <td>{r.advisor?.fullName || '—'}</td>
                <td style={{ color: STATUS_COLORS[r.status], fontWeight: 600 }}>
                  {STATUS_LABELS[r.status] || r.status}
                </td>
                <td>
                  {r.decisionNote || '—'}
                  {r.decidedAt && (
                    <div>
                      <small>{formatDate(r.decidedAt)}</small>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}