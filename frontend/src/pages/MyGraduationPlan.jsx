import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { PlanTerms, formatDate } from '../components/graduationPlan/planParts';

// Owner: M3 - requirement 114. An advising student views their ACCEPTED graduation plan, read-only.
// The server returns the plan only after the Coordinator accepted it; before that (draft, submitted or
// returned) the answer is empty, so this page shows nothing about it.
export default function MyGraduationPlan() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [plan, setPlan] = useState(undefined); // undefined = loading, null = no accepted plan
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdvising) return; // the menu item is shown to all students
    let active = true;
    api
      .get('/graduation-plans/mine')
      .then((d) => active && setPlan(d.plan))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [isAdvising]);

  if (!isAdvising) {
    return (
      <div>
        <h1>My graduation plan</h1>
        <p>Graduation plans are only for advising students.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div>
        <h1>My graduation plan</h1>
        <p role="alert" style={{ color: 'crimson' }}>{error}</p>
      </div>
    );
  }
  if (plan === undefined) return <p>Loading...</p>;

  return (
    <div style={{ maxWidth: 1000 }}>
      <h1>My graduation plan</h1>
      {plan === null ? (
        <p>You do not have an accepted graduation plan yet. It appears here once the Coordinator accepts it.</p>
      ) : (
        <>
          <p>
            <strong>Accepted</strong> on {formatDate(plan.acceptedAt)}
            {plan.decidedBy ? ` by ${plan.decidedBy.fullName}` : ''}. Prepared by your advisor
            {plan.advisor ? ` ${plan.advisor.fullName}` : ''}. The plan confirms you can complete the remaining
            graduation requirements within one year.
          </p>
          {plan.coordinatorNote && <p><strong>Coordinator note:</strong> {plan.coordinatorNote}</p>}
          <PlanTerms terms={plan.terms} />
          <p><strong>Total:</strong> {plan.totalHours} credit hours</p>
          {plan.exitExam && (
            <p>
              <strong>Exit exam:</strong> {plan.exitExam.courseCode} - {plan.exitExam.courseName} is covered by an
              approved exit exam instead of a term.
            </p>
          )}
        </>
      )}
    </div>
  );
}
