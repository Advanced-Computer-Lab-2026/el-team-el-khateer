import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';

const STATUS_COLOR = { Pending: '#b54708', Approved: '#067647', Rejected: '#b42318', Withdrawn: 'var(--muted)' };
const CLASH_COLOR = '#b42318';
const formatDate = (date) => (date ? new Date(date).toLocaleString() : '-');
const slotText = (slot) => {
  if (!slot) return '-';
  const type = slot.type ? `${slot.type.charAt(0).toUpperCase()}${slot.type.slice(1)}` : 'Slot';
  const group = slot.groupNumber == null ? '' : ` · Group ${slot.groupNumber}`;
  const time = [slot.day, slot.startTime && slot.endTime ? `${slot.startTime}-${slot.endTime}` : null]
    .filter(Boolean)
    .join(' ');
  return `${type}${group}${time ? ` · ${time}` : ''}${slot.location ? ` · ${slot.location}` : ''}`;
};

function DetailRow({ label, children }) {
  return (
    <tr>
      <th style={{ textAlign: 'left', verticalAlign: 'top', padding: '7px 16px 7px 0' }}>{label}</th>
      <td style={{ padding: '7px 0' }}>{children || '-'}</td>
    </tr>
  );
}

const NOTE_MAX = 500;

// Owner: M7 - requirements 46, 47, 48 (details, comparison, approve / reject with an optional note).
export default function SlotChangeDetails() {
  const { id } = useParams();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0); // bump to load the request again after a decision
  const [replacementId, setReplacementId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .get(`/slot-change-decisions/${encodeURIComponent(id)}`)
      .then((data) => {
        if (cancelled) return;
        setRequest(data.request);
        // Keep the chosen slot only while it is still available.
        setReplacementId((chosen) =>
          data.request.comparison?.alternatives?.some((a) => a.id === chosen && a.available) ? chosen : ''
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setRequest(null);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  // Approve (needs the exact replacement slot) or reject. The note is optional for both.
  const decide = async (decision) => {
    setBusy(true);
    setFeedback(null);
    try {
      const body = { decision, note };
      if (decision === 'approved') body.replacementSlotId = replacementId;
      const result = await api.patch(`/slot-change-decisions/${encodeURIComponent(id)}/decision`, body);
      setNote('');
      setFeedback({
        type: 'success',
        text:
          decision === 'approved'
            ? `Request approved. The student's schedule now has ${slotText(result.request.replacementSlot)}.`
            : 'Request rejected.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
      setReloadKey((key) => key + 1); // seats or the request may have changed meanwhile
    }
  };

  return (
    <div style={{ maxWidth: 1240 }}>
      <p><Link to="/slot-change-requests">← Back to slot-change requests</Link></p>
      <h1>Slot-change request</h1>

      {loading && !request && <p>Loading request...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          style={
            feedback.type === 'error'
              ? { color: '#b42318' }
              : { background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }
          }
        >
          {feedback.text}
        </p>
      )}

      {!error && request && (
        <>
          <section>
            <h2>Request details</h2>
            <table>
              <tbody>
                <DetailRow label="Student">
                  {request.student
                    ? `${request.student.fullName || 'Unknown student'}${request.student.studentId ? ` (${request.student.studentId})` : ''}`
                    : '-'}
                </DetailRow>
                <DetailRow label="Course">
                  {request.course ? `${request.course.code} - ${request.course.name}` : '-'}
                </DetailRow>
                <DetailRow label="Term">{request.term}</DetailRow>
                <DetailRow label="Component">{request.componentType}</DetailRow>
                <DetailRow label="Submitted">{formatDate(request.submittedAt)}</DetailRow>
                <DetailRow label="Status">
                  <strong style={{ color: STATUS_COLOR[request.status] }}>{request.status}</strong>
                </DetailRow>
                <DetailRow label="Current slot">{slotText(request.currentSlot)}</DetailRow>
                <DetailRow label="Preference note">{request.preferenceNote}</DetailRow>
              </tbody>
            </table>
          </section>

          {request.status === 'Pending' && (
            <section>
              <h2>Compare alternative slots</h2>
              {!request.comparison?.available ? (
                <p role="status">{request.comparison?.message || 'Slot comparison is unavailable.'}</p>
              ) : (
                <>
                  <p>Seats and timetable clashes are checked again when you approve.</p>
                  {request.comparison.current && (
                    <p>
                      Current slot: {slotText(request.comparison.current)} · {request.comparison.current.seatsLeft} seat(s) left
                    </p>
                  )}
                  {!request.comparison.offeringPublished && (
                    <p role="status" style={{ color: '#b54708' }}>
                      The offering is not currently published. Availability may change before a decision.
                    </p>
                  )}
                  {request.comparison.alternatives.length === 0 ? (
                    <p>No alternative {request.componentType} slots are available to compare.</p>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                        <thead>
                          <tr>
                            {['Replace with', 'Alternative slot', 'Seats left', 'Timetable conflicts', 'Availability'].map((heading) => (
                              <th key={heading} style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {request.comparison.alternatives.map((alternative) => (
                            <tr key={alternative.id}>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                <input
                                  type="radio"
                                  name="replacement-slot"
                                  aria-label={`Replace with ${slotText(alternative)}`}
                                  checked={replacementId === alternative.id}
                                  disabled={!alternative.available || busy}
                                  onChange={() => setReplacementId(alternative.id)}
                                />
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                {slotText(alternative)}
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                {alternative.seatsLeft}
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                {alternative.clashes.length === 0 ? (
                                  'None'
                                ) : (
                                  <ul style={{ margin: 0, paddingLeft: 18, color: CLASH_COLOR }}>
                                    {alternative.clashes.map((clash, index) => (
                                      <li key={`${clash.course?.code || 'course'}-${index}`}>
                                        {clash.course?.code ? `${clash.course.code}: ` : ''}
                                        {slotText(clash.slot)}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid var(--chip)' }}>
                                {alternative.available ? 'Available' : [
                                  !alternative.hasSeat && 'Full',
                                  alternative.clashes.length > 0 && 'Timetable clash',
                                ].filter(Boolean).join(' · ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              <h2>Decision</h2>
              <label htmlFor="response-note">Response note (optional)</label>
              <textarea
                id="response-note"
                value={note}
                maxLength={NOTE_MAX}
                rows={3}
                disabled={busy}
                style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6 }}
                placeholder="Visible to the student"
                onChange={(e) => setNote(e.target.value)}
              />
              <p style={{ color: 'var(--muted)', margin: '4px 0 12px' }}>{note.length}/{NOTE_MAX}</p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button onClick={() => decide('approved')} disabled={busy || !replacementId}>
                  {busy ? 'Saving...' : 'Approve with selected slot'}
                </button>
                <button onClick={() => decide('rejected')} disabled={busy}>
                  Reject
                </button>
                {!replacementId && request.comparison?.available && (
                  <span style={{ color: 'var(--muted)' }}>Select an available slot to approve.</span>
                )}
              </div>
            </section>
          )}

          {request.status !== 'Pending' && request.status !== 'Withdrawn' && (
            <section>
              <h2>Decision</h2>
              <table>
                <tbody>
                  {request.status === 'Approved' && (
                    <DetailRow label="Replacement slot">{slotText(request.replacementSlot)}</DetailRow>
                  )}
                  <DetailRow label="Response note">{request.responseNote}</DetailRow>
                  <DetailRow label="Responded by">{request.respondedBy?.fullName}</DetailRow>
                  <DetailRow label="Responded at">{formatDate(request.respondedAt)}</DetailRow>
                </tbody>
              </table>
            </section>
          )}

          {request.status === 'Withdrawn' && (
            <p>This request was withdrawn on {formatDate(request.withdrawnAt)}.</p>
          )}
        </>
      )}
    </div>
  );
}
