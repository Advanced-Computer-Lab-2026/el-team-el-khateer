import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Owner: M4 - req 73. Slot in ScheduleBuilder: <CreditHoursSummary session={session} />
export default function CreditHoursSummary({ session }) {
  const scheduleId = session.schedule._id;
  const version = session.schedule.version;

  const [hours, setHours] = useState(null);
  const [error, setError] = useState('');

  // Reload whenever the draft changes (its version moves), so the numbers stay current.
  useEffect(() => {
    let cancelled = false;
    api
      .get(`/advising-info/schedule/${scheduleId}/credit-hours`)
      .then((data) => {
        if (!cancelled) {
          setHours(data);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (error) return <p role="alert">{error}</p>;
  if (!hours) return <p>Loading credit hours...</p>;

  return (
    <section>
      <h2>Credit hours</h2>
      <table>
        <tbody>
          <tr>
            <th scope="row">Selected</th>
            <td>{hours.selected}</td>
          </tr>
          <tr>
            <th scope="row">Allowed</th>
            <td>{hours.allowed}</td>
          </tr>
          <tr>
            <th scope="row">Extra</th>
            <td>{hours.extra}</td>
          </tr>
          <tr>
            <th scope="row">Remaining</th>
            <td>{hours.remaining}</td>
          </tr>
        </tbody>
      </table>
      {hours.isProbation && <p>Probation: the allowance is reduced by 25% and cannot be increased.</p>}
      {hours.awaitingPaymentHours > 0 && (
        <p>{hours.awaitingPaymentHours} approved extra hours are waiting for payment and do not count yet.</p>
      )}
      {hours.overBy > 0 && <p role="alert">{hours.overBy} credit hours over the limit.</p>}
    </section>
  );
}