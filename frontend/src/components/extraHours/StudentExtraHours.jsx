import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { egp, formatDate } from './extraHoursLabels'; // M2's shared helpers
import { HistoryTable } from './ExtraHoursHistory';
import WithdrawButton from './WithdrawButton';

// Owner: M3 - requirement 95: the student's advisor (and the coordinator) view the status and decision
// history of the student's extra-hours requests. Shown on the Student Details page (M5).

const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

export default function StudentExtraHours({ student }) {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const isTheirAdvisor =
    user?.role === 'advisor' && String(student.advisor?._id || student.advisor) === String(user._id || user.id);
  const show = student.studentType === 'advising' && (isCoordinator || isTheirAdvisor);

  const [requests, setRequests] = useState(null); // null = still loading
  const [openId, setOpenId] = useState(null); // the request whose history is shown
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api
      .get(`/extra-hours-student/student/${student._id}`)
      .then((data) => setRequests(data.requests))
      .catch((err) => setError(err.message));
  }, [student._id]);

  useEffect(() => {
    if (show) load();
  }, [show, load]);

  if (!show) return null; // other advisors and other roles do not see this section

  const opened = requests && requests.find((r) => r._id === openId);

  return (
    <section style={{ marginTop: '1.5rem' }}>
      <h3>Extra-hours requests</h3>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && requests === null && <p>Loading extra-hours requests...</p>}
      {!error && requests && requests.length === 0 && <p>This student has no extra-hours requests.</p>}

      {!error && requests && requests.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                <th style={cell}>Submitted</th>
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
                  <td style={cell}>{r.term ? `${r.term.season} ${r.term.academicYear}` : '—'}</td>
                  <td style={cell}>{r.courses.map((c) => `${c.code} (${c.hours}h)`).join(', ')}</td>
                  <td style={cell}>{r.hours}</td>
                  <td style={cell}>{egp(r.total)}</td>
                  <td style={cell}>{r.statusLabel}</td>
                  <td style={cell}>
                    <button type="button" onClick={() => setOpenId(openId === r._id ? null : r._id)}>
                      {openId === r._id ? 'Hide history' : 'View history'}
                    </button>{' '}
                    {/* Req 96: only the advisor who made it (the server checks) and only while pending */}
                    {r.withdrawable && r.advisor?.email === user?.email && (
                      <WithdrawButton requestId={r._id} onWithdrawn={load} />
                    )}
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
    </section>
  );
}