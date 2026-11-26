import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';

// Owner: M3 - requirement 109. The coordinator approves or rejects exit-exam requests with a response note.
// Approval lets the course be represented by an exit exam in the graduation plan; rejection means the advisor
// must place the course in a valid term. The server checks every rule again (including, before approving,
// that the course is still the student's only remaining failed course).
const MAX_NOTE = 1000;

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];

const STATUS_LABELS = { pending: 'Pending Coordinator Decision', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS = { pending: '#b26a00', approved: 'green', rejected: 'crimson' };

const formatDate = (value) => (value ? new Date(value).toLocaleString() : '—');
const cell = { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };

export default function ExitExamRequests() {
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0); // increase to load the list again
  const [success, setSuccess] = useState('');

  // The decision box: only one request is open at a time.
  const [openId, setOpenId] = useState(null);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(null); // 'approved' | 'rejected' | null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .get(`/exit-exam-decisions?status=${status}`)
      .then((d) => active && setData(d))
      .catch((err) => active && setLoadError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [status, reload]);

  function changeTab(value) {
    setStatus(value);
    setSuccess('');
    closeBox();
  }

  function openBox(id) {
    setOpenId(id);
    setNote('');
    setConfirming(null);
    setError('');
    setSuccess('');
  }

  function closeBox() {
    setOpenId(null);
    setNote('');
    setConfirming(null);
    setError('');
  }

  async function decide(request) {
    setBusy(true);
    setError('');
    try {
      const updated = await api.patch(`/exit-exam-decisions/${request._id}/decision`, {
        decision: confirming,
        note,
      });
      setSuccess(
        `${updated.courseCode} for ${updated.student?.fullName || 'the student'} was ${updated.status}.`
      );
      closeBox();
      setReload((n) => n + 1); // the request leaves the Pending tab and the counts change
    } catch (err) {
      setError(err.message);
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  }

  const requests = data?.requests || [];
  const counts = data?.counts || {};

  return (
    <div style={{ maxWidth: 1240 }}>
      <h1>Exit-exam requests</h1>
      <p>
        <small>
          Approve or reject the exit-exam requests advisors sent for their students. A response note is required.
          An approved exit exam covers the student's only remaining failed course in the graduation plan; after a
          rejection the advisor must place the course in a valid term.
        </small>
      </p>

      <div role="tablist" aria-label="Request status" style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            onClick={() => changeTab(tab.value)}
            style={{ fontWeight: status === tab.value ? 700 : 400 }}
          >
            {tab.label} ({counts[tab.value] ?? 0})
          </button>
        ))}
      </div>

      {success && <p role="status" style={{ color: 'green' }}>{success}</p>}
      {loadError && <p role="alert" style={{ color: 'crimson' }}>{loadError}</p>}

      {loading && !data ? (
        <p>Loading...</p>
      ) : requests.length === 0 ? (
        <p>No {status === 'all' ? '' : `${status} `}exit-exam requests.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={cell}>Requested</th>
              <th style={cell}>Student</th>
              <th style={cell}>Course</th>
              <th style={cell}>Reason</th>
              <th style={cell}>Advisor</th>
              <th style={cell}>Status</th>
              <th style={cell}>Decision</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => {
              const isOpen = openId === r._id;
              return (
                <Fragment key={r._id}>
                  <tr>
                    <td style={cell}>{formatDate(r.createdAt)}</td>
                    <td style={cell}>
                      {r.student ? (
                        <>
                          <Link to={`/students/${r.student._id}`}>{r.student.fullName}</Link>
                          <div>
                            <small>
                              {r.student.studentId} - {r.student.major}, semester {r.student.currentSemester}
                            </small>
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={cell}>
                      {r.courseCode} - {r.courseName}
                      <div>
                        <small>Final grade: {r.failedGrade || '—'}</small>
                      </div>
                    </td>
                    <td style={{ ...cell, whiteSpace: 'pre-wrap', maxWidth: 260 }}>{r.reason}</td>
                    <td style={cell}>{r.advisor?.fullName || '—'}</td>
                    <td style={{ ...cell, color: STATUS_COLORS[r.status], fontWeight: 600 }}>
                      {STATUS_LABELS[r.status] || r.status}
                    </td>
                    <td style={cell}>
                      {r.status === 'pending' ? (
                        !isOpen && (
                          <button type="button" onClick={() => openBox(r._id)}>
                            Decide
                          </button>
                        )
                      ) : (
                        <>
                          <div style={{ whiteSpace: 'pre-wrap' }}>{r.decisionNote || '—'}</div>
                          <small>
                            {r.decidedBy?.fullName || '—'}, {formatDate(r.decidedAt)}
                          </small>
                        </>
                      )}
                    </td>
                  </tr>

                  {isOpen && (
                    <tr>
                      <td colSpan={7} style={{ ...cell, background: 'var(--surface-2)' }}>
                        <label htmlFor={`note-${r._id}`} style={{ display: 'block', marginBottom: '0.25rem' }}>
                          Response note for {r.student?.fullName || 'the student'} ({r.courseCode})
                        </label>
                        <textarea
                          id={`note-${r._id}`}
                          value={note}
                          onChange={(e) => {
                            setNote(e.target.value);
                            setConfirming(null);
                          }}
                          maxLength={MAX_NOTE}
                          rows={3}
                          style={{ width: '100%' }}
                          disabled={busy}
                        />
                        <div>
                          <small>
                            {note.length}/{MAX_NOTE}
                          </small>
                        </div>

                        {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}

                        {confirming ? (
                          <div style={{ marginTop: '0.3rem' }}>
                            <p>
                              <strong>
                                {confirming === 'approved' ? 'Approve' : 'Reject'} the exit exam for {r.courseCode}?
                              </strong>{' '}
                              {confirming === 'approved'
                                ? 'The course will be represented by an exit exam in the graduation plan.'
                                : 'The advisor will have to place the course in a valid term.'}{' '}
                              This cannot be changed later.
                            </p>
                            <button type="button" onClick={() => decide(r)} disabled={busy}>
                              {busy ? 'Saving...' : `Yes, ${confirming === 'approved' ? 'approve' : 'reject'}`}
                            </button>{' '}
                            <button type="button" onClick={() => setConfirming(null)} disabled={busy}>
                              Back
                            </button>
                          </div>
                        ) : (
                          <div style={{ marginTop: '0.3rem' }}>
                            <button type="button" onClick={() => setConfirming('approved')} disabled={!note.trim()}>
                              Approve
                            </button>{' '}
                            <button type="button" onClick={() => setConfirming('rejected')} disabled={!note.trim()}>
                              Reject
                            </button>{' '}
                            <button type="button" onClick={closeBox}>
                              Cancel
                            </button>
                            {!note.trim() && (
                              <small style={{ marginLeft: '0.5rem' }}>Write a response note first.</small>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}