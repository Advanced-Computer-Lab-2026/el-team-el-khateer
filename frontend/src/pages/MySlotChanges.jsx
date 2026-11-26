import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import { MUTED, RED, cell, table } from '../components/schedule/styles';

// Owner: M9 - requirements 41, 42: my slot-change requests with their status and the Advisor / Coordinator
// response (including an approved replacement slot), and withdrawing a Pending one.
const STATUS_COLOR = { Pending: '#b54708', Approved: '#067647', Rejected: RED, Withdrawn: MUTED };
const label = (type) => (type ? type.charAt(0).toUpperCase() + type.slice(1) : '');
const formatDate = (d) => (d ? new Date(d).toLocaleString() : '-');

const slotText = (s) =>
  s
    ? `${label(s.type)}${s.groupNumber ? ` group ${s.groupNumber}` : ''}, ${s.day} ${s.startTime}-${s.endTime}${
        s.location ? `, ${s.location}` : ''
      }`
    : '-';

function Response({ r }) {
  if (r.status === 'Pending') return <span style={{ color: MUTED }}>Waiting for a decision</span>;
  if (r.status === 'Withdrawn') return <span style={{ color: MUTED }}>You withdrew this request on {formatDate(r.withdrawnAt)}</span>;

  return (
    <div>
      {r.status === 'Approved' && (
        <div>
          <strong>New slot:</strong> {slotText(r.replacementSlot)}
        </div>
      )}
      <div>{r.responseNote || (r.status === 'Rejected' ? 'No reason was given.' : '')}</div>
      {r.respondedBy && (
        <div style={{ color: MUTED }}>
          {r.respondedBy.fullName} · {formatDate(r.respondedAt)}
        </div>
      )}
    </div>
  );
}

export default function MySlotChanges() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirming, setConfirming] = useState(null); // the request waiting for confirmation
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = () =>
    api
      .get('/slot-change-requests/me')
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((err) => setError(err.message));

  useEffect(() => {
    if (isAdvising) load();
  }, [isAdvising]);

  if (!isAdvising) {
    return (
      <div>
        <h1>My slot changes</h1>
        <p>Slot-change requests are only available to advising students.</p>
      </div>
    );
  }

  const closeModal = () => {
    if (busy) return;
    setConfirming(null);
    setModalError('');
  };

  const withdraw = async () => {
    setBusy(true);
    setModalError('');
    try {
      await api.patch(`/slot-change-requests/${confirming.id}/withdraw`);
      setConfirming(null);
      setSuccessMsg('Your slot-change request was withdrawn.');
      await load();
    } catch (err) {
      setModalError(err.message);
      await load(); // the request may have been decided meanwhile, so show its current status
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1>My slot changes</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!data && !error && <p>Loading requests...</p>}

      {successMsg && (
        <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>{successMsg}</p>
      )}

      {data && data.requests.length === 0 && (
        <p>
          You have not sent any slot-change requests yet. <Link to="/request-slot-change">Request a slot change</Link>
        </p>
      )}

      {data && data.requests.length > 0 && (
        <div style={{ overflowX: 'auto', maxWidth: 1240 }}>
          <table style={table}>
            <thead>
              <tr>
                <th style={cell}>Submitted</th>
                <th style={cell}>Course</th>
                <th style={cell}>Current slot</th>
                <th style={cell}>My note</th>
                <th style={cell}>Status</th>
                <th style={cell}>Response</th>
                <th style={cell} />
              </tr>
            </thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={r.id}>
                  <td style={{ ...cell, color: MUTED }}>{formatDate(r.submittedAt)}</td>
                  <td style={cell}>{r.course ? r.course.code : '-'}</td>
                  <td style={cell}>{slotText(r.currentSlot)}</td>
                  <td style={cell}>{r.preferenceNote || '-'}</td>
                  <td style={cell}>
                    <strong style={{ color: STATUS_COLOR[r.status] }}>{r.status}</strong>
                  </td>
                  <td style={cell}>
                    <Response r={r} />
                  </td>
                  <td style={{ ...cell, textAlign: 'right' }}>
                    {r.status === 'Pending' && (
                      <button
                        onClick={() => {
                          setSuccessMsg('');
                          setConfirming(r);
                        }}
                      >
                        Withdraw
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming && (
        <Modal
          title="Withdraw slot-change request"
          onClose={closeModal}
          width={460}
          footer={
            <>
              <button onClick={closeModal} disabled={busy}>Cancel</button>
              <button onClick={withdraw} disabled={busy}>{busy ? 'Withdrawing...' : 'Yes, withdraw'}</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            Withdraw your request to change <strong>{confirming.course ? confirming.course.code : 'this course'}</strong>{' '}
            ({slotText(confirming.currentSlot)})?
          </p>
          <p style={{ color: MUTED }}>Your advisor will no longer see it as pending. You can send a new request later.</p>
          {modalError && <p style={{ color: RED }}>{modalError}</p>}
        </Modal>
      )}
    </div>
  );
}