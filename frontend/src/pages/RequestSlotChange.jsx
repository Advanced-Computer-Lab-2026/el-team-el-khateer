import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import { cell, table, MUTED, RED } from '../components/schedule/styles';

// Owner: M9 - requirement 40: an advising student asks to change ONE lecture / tutorial / lab slot of
// their completed schedule (only while it is Ready for Student Review and before the advising deadline).
// The student only sends a request, with an optional preference note. They cannot change the slot themselves.
const NOTE_MAX = 500;
const label = (type) => (type ? type.charAt(0).toUpperCase() + type.slice(1) : '');

export default function RequestSlotChange() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [choice, setChoice] = useState(null); // { course, slot } waiting for a note + confirmation
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = () =>
    api
      .get('/slot-change-requests/eligible')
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
        <h1>Request a slot change</h1>
        <p>Slot-change requests are only available to advising students.</p>
      </div>
    );
  }

  const openRequest = (course, slot) => {
    setChoice({ course, slot });
    setNote('');
    setModalError('');
  };

  const closeRequest = () => {
    if (busy) return;
    setChoice(null);
    setModalError('');
  };

  const submit = async () => {
    setBusy(true);
    setModalError('');
    try {
      await api.post('/slot-change-requests', {
        courseId: choice.course.courseId,
        slotId: choice.slot.slotId,
        preferenceNote: note,
      });
      setChoice(null);
      setSuccessMsg('Your slot-change request was submitted. Your advisor will review it.');
      await load();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1>Request a slot change</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!data && !error && <p>Loading your schedule...</p>}

      {successMsg && (
        <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>
          {successMsg} <Link to="/my-slot-changes">See my slot changes</Link>
        </p>
      )}

      {data && !data.available && <p>{data.reason}</p>}

      {data && data.available && (
        <>
          <p style={{ color: MUTED }}>
            {data.term} · Advising deadline: {new Date(data.advisingDeadline).toLocaleDateString()} · Choose the lecture,
            tutorial or lab you want changed. You can send a request for one slot at a time.
          </p>

          {data.courses.map((course) => (
            <div key={course.courseId} style={{ marginBottom: 12, maxWidth: 800 }}>
              <h3 style={{ marginBottom: 8 }}>
                {course.code} {course.name && `- ${course.name}`}
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={cell}>Type</th>
                      <th style={cell}>Group</th>
                      <th style={cell}>Day</th>
                      <th style={cell}>Time</th>
                      <th style={cell}>Room</th>
                      <th style={cell} />
                    </tr>
                  </thead>
                  <tbody>
                    {course.slots.map((slot) => (
                      <tr key={slot.slotId}>
                        <td style={cell}>{label(slot.type)}</td>
                        <td style={cell}>{slot.groupNumber ?? '-'}</td>
                        <td style={cell}>{slot.day}</td>
                        <td style={cell}>
                          {slot.startTime}-{slot.endTime}
                        </td>
                        <td style={cell}>{slot.location || '-'}</td>
                        <td style={{ ...cell, textAlign: 'right' }}>
                          {slot.pending ? (
                            <span style={{ color: MUTED }}>Request pending</span>
                          ) : (
                            <button onClick={() => openRequest(course, slot)}>Request change</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}

      {choice && (
        <Modal
          title="Request a slot change"
          onClose={closeRequest}
          width={480}
          footer={
            <>
              <button onClick={closeRequest} disabled={busy}>Cancel</button>
              <button onClick={submit} disabled={busy}>{busy ? 'Submitting...' : 'Submit request'}</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            <strong>{choice.course.code}</strong> - {label(choice.slot.type)} group {choice.slot.groupNumber ?? '-'},{' '}
            {choice.slot.day} {choice.slot.startTime}-{choice.slot.endTime}
          </p>
          <label htmlFor="slot-note">Preference note (optional)</label>
          <textarea
            id="slot-note"
            value={note}
            maxLength={NOTE_MAX}
            rows={4}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6 }}
            placeholder="e.g. I would prefer a group on Tuesday"
            onChange={(e) => setNote(e.target.value)}
          />
          <p style={{ color: MUTED, margin: '4px 0 0' }}>
            {note.length}/{NOTE_MAX} · Your advisor or the coordinator decides. Your schedule does not change until they
            approve.
          </p>
          {modalError && <p style={{ color: RED }}>{modalError}</p>}
        </Modal>
      )}
    </div>
  );
}