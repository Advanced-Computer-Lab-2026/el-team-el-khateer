import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { egp, formatDate } from './extraHoursLabels';
import { HistoryTable } from './ExtraHoursHistory';
import WithdrawButton from './WithdrawButton';

// Reqs 95, 96: the extra-hours requests the signed-in advisor made, with status, decision history
// and a Withdraw button while a request is still pending.
const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

export default function AdvisorExtraHours() {
  const [requests, setRequests] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api
      .get('/extra-hours-student/advisor/mine')
      .then((d) => setRequests(d.requests))
      .catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  const opened = requests && requests.find((r) => r._id === openId);

  return (
    <div>
      <h1>Extra-hours requests</h1>
      <p>The requests you made. To make a new one, open the student from "Advising students".</p>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && requests === null && <p>Loading your requests...</p>}
      {!error && requests && requests.length === 0 && <p>You have not made any extra-hours requests yet.</p>}
      {!error && requests && requests.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                <th style={cell}>Submitted</th>
                <th style={cell}>Student</th>
                <th style={cell}>Term</th>
                <th style={cell}>Courses</th>
                <th style={cell}>Hours</th>
                <th style={cell}>Total</th>
                <th style={cell}>Status</th>
                <th style={cell} />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r._id}>
                  <td style={cell}>{formatDate(r.createdAt)}</td>
                  <td style={cell}>{r.student ? `${r.student.fullName} (${r.student.studentId})` : '—'}</td>
                  <td style={cell}>{r.term ? `${r.term.season} ${r.term.academicYear}` : '—'}</td>
                  <td style={cell}>{r.courses.map((c) => `${c.code} (${c.hours}h)`).join(', ')}</td>
                  <td style={cell}>{r.hours}</td>
                  <td style={cell}>{egp(r.total)}</td>
                  <td style={cell}>{r.statusLabel}</td>
                  <td style={cell}>
                    <button type="button" onClick={() => setOpenId(openId === r._id ? null : r._id)}>
                      {openId === r._id ? 'Hide history' : 'View history'}
                    </button>{' '}
                    {r.withdrawable && <WithdrawButton requestId={r._id} onWithdrawn={load} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {opened && (
            <div style={{ marginTop: '0.75rem' }}>
              <p>
                <strong>Status:</strong> {opened.statusLabel}
              </p>
              <HistoryTable events={opened.history} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
