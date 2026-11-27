import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { confirmDialog } from '../components/confirmDialog';

// Owner: M10 - requirement 68: the details of one mandatory-course removal request.
// Requirement 69: the coordinator approves or rejects it with a response note.
// Approval removes the course from the mandatory list and any unprocessed draft. Rejection leaves it mandatory.
const REASON_LABELS = {
  first_makeup: 'Incorrect designation: first makeup not taken yet',
  second_makeup: 'Incorrect designation: eligible for a second makeup',
  over_157_hours: 'Deferral: completed more than 157 hours',
  restricted_pair: 'Deferral: restricted pair of CS, Math or Physics courses in the same term',
};
const STATUS_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS = { pending: '#b54708', approved: 'green', rejected: 'crimson' };
const formatDate = (d) => (d ? new Date(d).toLocaleString() : '-');

function Row({ label, children }) {
  return (
    <tr>
      <th style={{ textAlign: 'left', paddingRight: 16, verticalAlign: 'top', whiteSpace: 'nowrap' }}>{label}</th>
      <td>{children}</td>
    </tr>
  );
}

function DecisionForm({ request, onDecided }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision) {
    const question = decision === 'approved'
      ? `Approve? ${request.courseCode} will no longer be mandatory and will be removed from any unprocessed draft.`
      : `Reject? ${request.courseCode} will stay mandatory.`;
    if (!(await confirmDialog(question, decision === 'approved'
      ? { title: 'Approve removal', confirmLabel: 'Approve' }
      : { title: 'Reject removal', confirmLabel: 'Reject' }))) return;
    setError('');
    setBusy(true);
    try {
      onDecided(await api.patch(`/mandatory-removals/${request._id}/decision`, { decision, note }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 6, padding: 8, background: '#fff', border: '1px solid var(--border-strong)', borderRadius: 6 }}>
      <label>
        Response note
        <br />
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={1000}
          style={{ width: '100%' }}
          placeholder="Shown to the advisor with the decision"
        />
      </label>
      <p>
        <small>
          Approving removes the course from the student&apos;s mandatory list and from any unprocessed draft schedule.
          Rejecting leaves it mandatory.
        </small>
      </p>
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      <button type="button" onClick={() => decide('approved')} disabled={busy || !note.trim()}>
        Approve
      </button>{' '}
      <button type="button" onClick={() => decide('rejected')} disabled={busy || !note.trim()}>
        Reject
      </button>
    </div>
  );
}

export default function MandatoryRemovalDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    api
      .get(`/mandatory-removals/${encodeURIComponent(id)}`)
      .then((d) => !cancelled && setRequest(d.request))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const back = <p><Link to="/mandatory-removals">← Back to removal requests</Link></p>;

  if (error && !request) return <div>{back}<p role="alert" style={{ color: 'crimson' }}>{error}</p></div>;
  if (!request) return <div>{back}<p>Loading request...</p></div>;

  const s = request.student || {};
  const e = request.evidence || {};

  return (
    <div>
      {back}
      <h1>Removal request: {request.courseCode}</h1>
      {message && <p style={{ color: 'green' }}>{message}</p>}

      <h2>Request</h2>
      <table>
        <tbody>
          <Row label="Status">
            <strong style={{ color: STATUS_COLORS[request.status] }}>{STATUS_LABELS[request.status]}</strong>
          </Row>
          <Row label="Course">
            {request.courseCode} - {request.courseName}
            {request.course?.creditHours ? ` (${request.course.creditHours} CH)` : ''}
          </Row>
          <Row label="Why it is mandatory">{request.mandatoryReason === 'failed' ? 'Failed' : 'Unattended'}</Row>
          <Row label="Removal reason">
            {REASON_LABELS[request.reasonType] || request.reasonType}
            {request.pairedCourseCode ? ` (taken with ${request.pairedCourseCode})` : ''}
          </Row>
          <Row label="Advisor's explanation">{request.note}</Row>
          <Row label="Requested by">
            {request.advisor?.fullName} <small>({request.advisor?.email})</small>
          </Row>
          <Row label="Submitted">{formatDate(request.createdAt)}</Row>
          <Row label="Term">{request.term ? `${request.term.season} ${request.term.academicYear}` : '-'}</Row>
        </tbody>
      </table>

      <h2>Student</h2>
      <table>
        <tbody>
          <Row label="Name">{s.fullName} ({s.studentId})</Row>
          <Row label="GUC email">{s.email}</Row>
          <Row label="Major / semester">{s.major}, semester {s.currentSemester}</Row>
          <Row label="GPA / standing">{s.gpa ?? '-'} / {s.academicStanding || '-'}</Row>
        </tbody>
      </table>

      <h2>Checked when the request was made</h2>
      <table>
        <tbody>
          <Row label="Final grade">{e.finalGrade || '-'}</Row>
          <Row label="First makeup">{e.firstMakeupGrade || 'Not taken'}</Row>
          <Row label="Second makeup">{e.secondMakeupGrade || 'Not taken'}</Row>
          <Row label="Failed courses">{e.failedCourses ?? '-'}</Row>
          <Row label="Completed hours">{e.completedHours ?? '-'}</Row>
        </tbody>
      </table>

      <h2>Decision</h2>
      {request.status === 'pending' ? (
        user?.role === 'coordinator' ? (
          <DecisionForm
            request={request}
            onDecided={(result) => {
              setRequest(result.request);
              setMessage(result.message);
            }}
          />
        ) : (
          <p>Waiting for the coordinator.</p>
        )
      ) : (
        <table>
          <tbody>
            <Row label="Decision">
              <strong style={{ color: STATUS_COLORS[request.status] }}>{STATUS_LABELS[request.status]}</strong>
            </Row>
            <Row label="Response note">{request.responseNote}</Row>
            <Row label="Decided by">{request.decidedBy?.fullName || '-'}</Row>
            <Row label="Decided at">{formatDate(request.decidedAt)}</Row>
          </tbody>
        </table>
      )}
    </div>
  );
}
