import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M3 - requirement 115. An advising student views the status and the coordinator's response for an
// exit-exam request their advisor submitted for them (requests come from req 108, decisions from req 109).
// The menu item is shown to all students, so normal students get a short explanation instead.
const STATUS_LABELS = { pending: 'Pending Coordinator Decision', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS = { pending: '#b26a00', approved: 'green', rejected: 'crimson' };

// What each status means for the student.
const STATUS_MEANING = {
  pending: 'Your advisor requested an exit exam for this course. The coordinator has not decided yet.',
  approved:
    'The coordinator approved the exit exam. This course will be covered by an exit exam in your graduation plan instead of being placed in a term.',
  rejected:
    'The coordinator rejected the exit exam. Your advisor will place this course in a valid term of your graduation plan instead.',
};

const formatDate = (value) => (value ? new Date(value).toLocaleString() : '—');
const cell = { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };

export default function MyExitExam() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdvising = user && user.studentType === 'advising';

  const [requests, setRequests] = useState(null); // null = still loading
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdvising) return; // the menu item is shown to all students
    let active = true;
    api
      .get('/exit-exams/mine')
      .then((data) => active && setRequests(data.requests))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [isAdvising]);

  // Same as My extra hours: go back to the previous page, or to Profile if there is none.
  const back = (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))}
      style={{ marginBottom: '0.5rem' }}
    >
      ← Back
    </button>
  );

  if (!isAdvising) {
    return (
      <div>
        {back}
        <h1>My exit exam</h1>
        <p>Exit exams are requested by advisors for advising students only.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {back}
        <h1>My exit exam</h1>
        <p role="alert" style={{ color: 'crimson' }}>{error}</p>
      </div>
    );
  }

  if (requests === null) return <p>Loading...</p>;

  const latest = requests[0]; // newest first

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>My exit exam</h1>

      {!latest ? (
        <p>No exit-exam request has been submitted for you.</p>
      ) : (
        <>
          {/* The latest request: the one that matters now. */}
          <section
            aria-labelledby="latest-exit-exam"
            style={{
              border: `2px solid ${STATUS_COLORS[latest.status] || 'var(--chip)'}`,
              borderRadius: 8,
              padding: '0.6rem',
              marginBottom: '0.9rem',
              background: '#fff',
            }}
          >
            <h2 id="latest-exit-exam" style={{ marginTop: 0 }}>
              {latest.courseCode} - {latest.courseName}
            </h2>
            <p style={{ fontSize: '1.1rem', margin: '0 0 0.5rem' }}>
              Status:{' '}
              <strong style={{ color: STATUS_COLORS[latest.status] }}>
                {STATUS_LABELS[latest.status] || latest.status}
              </strong>
            </p>
            <p>{STATUS_MEANING[latest.status]}</p>

            <table style={{ borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <th style={cell}>Coordinator response</th>
                  <td style={{ ...cell, whiteSpace: 'pre-wrap' }}>
                    {latest.decisionNote || 'No response yet.'}
                  </td>
                </tr>
                <tr>
                  <th style={cell}>Decided</th>
                  <td style={cell}>{formatDate(latest.decidedAt)}</td>
                </tr>
                <tr>
                  <th style={cell}>Requested by</th>
                  <td style={cell}>
                    {latest.advisor?.fullName || '—'}, {formatDate(latest.createdAt)}
                  </td>
                </tr>
                <tr>
                  <th style={cell}>Advisor's reason</th>
                  <td style={{ ...cell, whiteSpace: 'pre-wrap' }}>{latest.reason}</td>
                </tr>
                <tr>
                  <th style={cell}>Your final grade</th>
                  <td style={cell}>{latest.failedGrade || '—'}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Every request, including earlier ones (e.g. a rejected request before a new one). */}
          <h2>All exit-exam requests for me</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={cell}>Requested</th>
                <th style={cell}>Course</th>
                <th style={cell}>Requested by</th>
                <th style={cell}>Status</th>
                <th style={cell}>Coordinator response</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r._id}>
                  <td style={cell}>{formatDate(r.createdAt)}</td>
                  <td style={cell}>
                    {r.courseCode} - {r.courseName}
                  </td>
                  <td style={cell}>{r.advisor?.fullName || '—'}</td>
                  <td style={{ ...cell, color: STATUS_COLORS[r.status], fontWeight: 600 }}>
                    {STATUS_LABELS[r.status] || r.status}
                  </td>
                  <td style={cell}>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{r.decisionNote || '—'}</div>
                    {r.decidedAt && <small>{formatDate(r.decidedAt)}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}