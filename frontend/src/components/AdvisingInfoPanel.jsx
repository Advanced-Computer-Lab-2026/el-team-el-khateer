import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M4 - req 59. Usage: <AdvisingInfoPanel studentId="64-10001" />
export default function AdvisingInfoPanel({ studentId }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get(`/advising-info/${encodeURIComponent(studentId)}`)
      .then((data) => {
        if (!cancelled) {
          setInfo(data);
          setError('');
        }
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
  }, [studentId]);

  if (loading) return <p>Loading advising information...</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!info) return null;

  const { advisingReasons, creditHours, schedule, bachelorProject } = info;

  return (
    <section>
      <h2>Advising information</h2>

      <h3>Advising reasons</h3>
      {advisingReasons.length === 0 ? (
        <p>No advising reason recorded.</p>
      ) : (
        <ul>
          {advisingReasons.map((r) => (
            <li key={r.code}>{r.label}</li>
          ))}
        </ul>
      )}

      <h3>Credit-hour allowance</h3>
      {creditHours ? (
        <p>
          {creditHours.allowed} hours
          {creditHours.isProbation
            ? ` (standard ${creditHours.standard}, reduced by 25% for probation; no increase allowed)`
            : ` (standard allowance for semester ${info.student.currentSemester})`}
        </p>
      ) : (
        <p>Not available: the student has no current semester.</p>
      )}

      <h3>Schedule status</h3>
      <p>
        {schedule.workflowStatus}
        {schedule.term ? ` (${schedule.term})` : ''}
      </p>
      {schedule.blockingStep && schedule.blockingStep !== 'None' && (
        <p>Next step: {schedule.blockingStep}</p>
      )}

      <h3>Bachelor project</h3>
      <p>{bachelorProject.eligible ? 'Eligible' : 'Not eligible'}</p>
      {bachelorProject.reasons.length > 0 && (
        <ul>
          {bachelorProject.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}