import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  DECISION_LABELS,
  SETTLEMENT_STATUS_LABELS,
  egp,
  formatDate,
  optionLabel,
} from '../components/extraHours/extraHoursLabels';
import ExtraHoursHistory from '../components/extraHours/ExtraHoursHistory'; // M3 - req 95

// Owner: M2 - requirement 84: the details of one extra-hours request.
// Requirement 87: the coordinator approves or rejects it with a response note. Requirement 95 comes later.
const checkMark = (passed) => (passed === null ? 'ℹ' : passed ? '✔' : '✘');
const checkColor = (passed) => (passed === null ? undefined : passed ? 'green' : 'crimson');

// Req 87. The server re-checks the eligibility rules and the itemized cost before approving.
function DecisionForm({ requestId, onDecided }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision) {
    setError('');
    setBusy(true);
    try {
      const res = await api.patch(`/extra-hours-review/${requestId}/decision`, { decision, note });
      onDecided(res.request);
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
          placeholder="Shown with the decision"
        />
      </label>
      <p>
        <small>
          Approving confirms the eligibility rules and the itemized cost and lets the student settle the amount.
          The extra hours become active only after the student pays or adds it to the next installment.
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

export default function ExtraHoursRequestDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'coordinator') return;
    let cancelled = false;
    setError('');
    api
      .get(`/extra-hours-review/${encodeURIComponent(id)}`)
      .then((d) => !cancelled && setRequest(d.request))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [id, user]);

  const back = (
    <button type="button" onClick={() => navigate('/extra-hours-requests')} style={{ marginBottom: '0.5rem' }}>
      ← Back to extra-hours requests
    </button>
  );

  if (user?.role !== 'coordinator') {
    return (
      <div>
        <h1>Extra-hours request</h1>
        <p>Only the coordinator can view extra-hours request details.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div>
        {back}
        <h1>Extra-hours request</h1>
        <p role="alert" style={{ color: 'crimson' }}>{error}</p>
      </div>
    );
  }
  if (!request) return <p>Loading request...</p>;

  const r = request;
  const s = r.student || {};

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>Extra-hours request</h1>

      <section>
        <h2>Request</h2>
        <p><strong>Submitted:</strong> {formatDate(r.createdAt)}</p>
        <p><strong>Term:</strong> {r.term ? `${r.term.season} ${r.term.academicYear}` : '—'}</p>
        <p><strong>Requesting advisor:</strong> {r.advisor?.fullName} ({r.advisor?.email})</p>
        <p><strong>Reason:</strong> {r.reason}</p>
      </section>

      <section>
        <h2>Student</h2>
        <p>
          <strong>{s.fullName}</strong> ({s.studentId}) - {s.major}, semester {s.currentSemester}
        </p>
        <p>
          <strong>GPA:</strong> {s.gpa ?? '—'} | <strong>Standing:</strong> {s.academicStanding || '—'}
        </p>
      </section>

      <section>
        <h2>Requested courses and itemized cost</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
              <th>Course</th>
              <th>Name</th>
              <th>Credit hours</th>
              <th>Requested hours</th>
              <th>Kind</th>
              <th>Price per hour</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {r.courses.map((c) => (
              <tr key={String(c.course)} style={{ borderBottom: '1px solid var(--border)' }}>
                <td>{c.code}</td>
                <td>{c.name}</td>
                <td>{c.creditHours}</td>
                <td>{c.hours}</td>
                <td>{c.repeated ? 'Repeated' : 'New'}</td>
                <td>{egp(c.pricePerHour)}</td>
                <td>{egp(c.amount)}</td>
              </tr>
            ))}
            <tr style={{ fontWeight: 600 }}>
              <td colSpan={3}>Total</td>
              <td>{r.hours}</td>
              <td colSpan={2}></td>
              <td>{egp(r.amount)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2>Eligibility checks</h2>
        <p><small>Checked when the request was submitted.</small></p>
        <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
          {r.eligibility.map((c) => (
            <li key={c.rule} style={{ marginBottom: 6 }}>
              <span style={{ color: checkColor(c.passed), fontWeight: 600 }}>{checkMark(c.passed)} {c.rule}</span>
              <br />
              <small>{c.detail}</small>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Coordinator decision</h2>
        <p><strong>Decision:</strong> {DECISION_LABELS[r.status] || r.status}</p>
        {r.decidedAt && (
          <p>
            <strong>Decided:</strong> {formatDate(r.decidedAt)}{r.decidedBy ? ` by ${r.decidedBy.fullName}` : ''}
          </p>
        )}
        {r.decisionNote && <p><strong>Response note:</strong> {r.decisionNote}</p>}
        {r.status === 'pending' && <DecisionForm requestId={r._id} onDecided={setRequest} />}
      </section>

      <section>
        <h2>Settlement</h2>
        <p><strong>Option:</strong> {optionLabel(r.settlementOption)}</p>
        <p><strong>Status:</strong> {SETTLEMENT_STATUS_LABELS[r.settlementStatus] || r.settlementStatus}</p>
        <p><strong>Hours active:</strong> {r.hoursActive ? 'Yes' : 'No'}</p>
        {r.settledAt && <p><strong>Settled:</strong> {formatDate(r.settledAt)}</p>}
      </section>
       <ExtraHoursHistory requestId={r._id} key={r.updatedAt} /> {/* M3 - req 95: status and decision history */}
    </div>
  );
}
