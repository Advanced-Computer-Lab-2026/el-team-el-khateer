import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';

const STATUS_COLOR = { Pending: '#b54708', Approved: '#067647', Rejected: '#b42318', Withdrawn: '#667085' };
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

          {request.status === 'Pending' && (
            <section>
              <h2>Compare alternative slots</h2>
              {!request.comparison?.available ? (
                <p role="status">{request.comparison?.message || 'Slot comparison is unavailable.'}</p>
              ) : (
                <>
                  <p>Seat counts and timetable conflicts are a snapshot and must be rechecked before a decision.</p>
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
                            {['Alternative slot', 'Seats left', 'Timetable conflicts', 'Availability'].map((heading) => (
                              <th key={heading} style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e4e7eb' }}>
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {request.comparison.alternatives.map((alternative) => (
                            <tr key={alternative.id}>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid #e4e7eb' }}>
                                {slotText(alternative)}
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid #e4e7eb' }}>
                                {alternative.seatsLeft}
                              </td>
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid #e4e7eb' }}>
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
                              <td style={{ padding: '8px 12px', borderBottom: '1px solid #e4e7eb' }}>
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
