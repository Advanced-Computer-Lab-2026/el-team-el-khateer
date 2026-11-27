import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { PlanTerms, StatusBadge, formatDate } from '../components/graduationPlan/planParts';

// Owner: M4 - requirement 113 (the Coordinator accepts or rejects a submitted plan with a response note) and 110
// (details and status). The creating advisor also sees it here in any status, with the Coordinator's note and the
// decision history; a returned plan can be corrected in the builder and resubmitted.
const MAX_NOTE = 1000;
const ACTION_LABELS = { submitted: 'Submitted', accepted: 'Accepted', rejected: 'Rejected (returned to advisor)' };

function DecisionForm({ planId, onDecided }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision) {
    if (!note.trim()) {
      setError('Please write a response note.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const d = await api.patch(`/graduation-plan-review/${planId}/decision`, { decision, note });
      onDecided(d.plan);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label htmlFor="plan-note" style={{ display: 'block', marginBottom: 4 }}>
        Response note (required)
      </label>
      <textarea
        id="plan-note"
        rows={4}
        maxLength={MAX_NOTE}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        style={{ width: '100%' }}
      />
      <div><small>{note.length}/{MAX_NOTE}</small></div>
      <p><small>Accepting confirms the student can complete the remaining requirements within one year. Rejecting returns the plan to its advisor as a private draft.</small></p>
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      <button type="button" disabled={busy} onClick={() => decide('accepted')}>Accept plan</button>
      <button type="button" disabled={busy} onClick={() => decide('rejected')} style={{ marginLeft: 8 }}>Reject plan</button>
    </div>
  );
}

export default function GraduationPlanDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/graduation-plan-review/${encodeURIComponent(id)}`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const back = (
    <button type="button" onClick={() => navigate('/graduation-plans')} style={{ marginBottom: '0.5rem' }}>
      &larr; Back to graduation plans
    </button>
  );

  if (error) {
    return (
      <div>
        {back}
        <h1>Graduation plan</h1>
        <p role="alert" style={{ color: 'crimson' }}>{error}</p>
      </div>
    );
  }
  if (!data) return <p>Loading plan...</p>;

  const { plan, validation } = data;
  const isCoordinator = user?.role === 'coordinator';
  const problems = validation ? [...validation.errors, ...validation.incomplete] : [];

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>Graduation plan</h1>

      <p>
        <strong>{plan.student?.fullName}</strong> ({plan.student?.studentId}) - {plan.student?.major}, semester{' '}
        {plan.student?.currentSemester}
      </p>
      <p><strong>Advisor:</strong> {plan.advisor?.fullName} ({plan.advisor?.email})</p>
      <p><strong>Status:</strong> <StatusBadge status={plan.status} /></p>
      {plan.isPrivate && <p><small>This plan is a private draft: only its advisor can see it.</small></p>}
      {plan.submittedAt && <p><strong>Submitted:</strong> {formatDate(plan.submittedAt)}</p>}

      <h2>Terms</h2>
      <PlanTerms terms={plan.terms} limits={validation?.termHours} />
      <p><strong>Total:</strong> {plan.totalHours} credit hours in {plan.courseCount} courses</p>
      {plan.exitExam && (
        <p>
          <strong>Exit exam:</strong> {plan.exitExam.courseCode} - {plan.exitExam.courseName} is covered by an approved
          exit exam instead of a term.
        </p>
      )}

      {isCoordinator && plan.status === 'submitted' && validation && (
        problems.length === 0 ? (
          <p style={{ color: 'green' }}>The plan passes every rule: seasons, prerequisite order and hour limits.</p>
        ) : (
          <div style={{ color: 'crimson' }}>
            <p>The plan no longer passes every rule:</p>
            <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )
      )}

      <h2>Decision</h2>
      {plan.decisionNote && (
        <p>
          <strong>Coordinator note:</strong> {plan.decisionNote}
          {plan.decidedAt && <><br /><small>{formatDate(plan.decidedAt)}{plan.decidedBy ? ` by ${plan.decidedBy.fullName}` : ''}</small></>}
        </p>
      )}
      {isCoordinator && plan.status === 'submitted' ? (
        <DecisionForm planId={plan._id} onDecided={(p) => setData((d) => ({ ...d, plan: p }))} />
      ) : (
        !plan.decisionNote && <p>{plan.status === 'submitted' ? 'Waiting for the Coordinator.' : 'No decision yet.'}</p>
      )}

      {!isCoordinator && plan.isEditable && (
        <button type="button" onClick={() => navigate(`/graduation-plan-builder/${plan.student?._id}`)} style={{ marginTop: 6 }}>
          {plan.status === 'rejected' ? 'Correct and resubmit in the builder' : 'Continue in the builder'}
        </button>
      )}

      {plan.history.length > 0 && (
        <>
          <h2>History</h2>
          <ul>
            {plan.history.map((h) => (
              <li key={`${h.action}-${h.at}`}>
                {formatDate(h.at)} - {ACTION_LABELS[h.action] || h.action} by {h.by?.fullName || 'unknown'}
                {h.note ? `: ${h.note}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
