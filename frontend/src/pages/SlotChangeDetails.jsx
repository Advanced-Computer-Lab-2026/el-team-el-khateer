import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';

const STATUS_COLOR = { Pending: '#b54708', Approved: '#067647', Rejected: '#b42318', Withdrawn: '#667085' };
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

// Owner: M7 - requirement 46.
export default function SlotChangeDetails() {
  const { id } = useParams();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setRequest(null);

    api
      .get(`/slot-change-decisions/${encodeURIComponent(id)}`)
      .then((data) => {
        if (!cancelled) setRequest(data.request);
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
  }, [id]);

  return (
    <div style={{ maxWidth: 850 }}>
      <p><Link to="/slot-change-requests">← Back to slot-change requests</Link></p>
      <h1>Slot-change request</h1>

      {loading && <p>Loading request...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

      {!loading && !error && request && (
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
