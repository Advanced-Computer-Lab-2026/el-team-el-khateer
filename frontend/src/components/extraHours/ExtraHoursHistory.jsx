import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { formatDate } from './extraHoursLabels'; // M2's shared helper

// Owner: M3 - requirement 95: the status and decision history of an extra-hours request.
// Used on the student's "My extra hours" page and on M2's ExtraHoursRequestDetails page (coordinator).

const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

// One line per event, oldest first (Requested -> Approved/Rejected -> payment or installment).
export function HistoryTable({ events }) {
  return (
    <table>
      <thead>
        <tr>
          <th style={cell}>Date</th>
          <th style={cell}>Action</th>
          <th style={cell}>By</th>
          <th style={cell}>Details</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e, i) => (
          <tr key={i}>
            <td style={cell}>{formatDate(e.at)}</td>
            <td style={cell}>{e.action}</td>
            <td style={cell}>{e.by || '—'}</td>
            <td style={cell}>{e.detail || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Loads one request's status and history from GET /api/extra-hours-student/:id
// (allowed for the student, their advisor and the coordinator).
export default function ExtraHoursHistory({ requestId }) {
  const [request, setRequest] = useState(null); // null = still loading
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true; // ignore a late answer if the page already changed
    api
      .get(`/extra-hours-student/${requestId}`)
      .then((data) => active && setRequest(data.request))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [requestId]);

  return (
    <section>
      <h2>Status and decision history</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && !request && <p>Loading history...</p>}
      {!error && request && (
        <>
          <p>
            <strong>Status:</strong> {request.statusLabel}
          </p>
          <HistoryTable events={request.history} />
        </>
      )}
    </section>
  );
}