import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
// >>> [44]
import ReviewSearch from '../components/slotChange/ReviewSearch';
// <<< [44]
// >>> [45]
import ReviewFilters from '../components/slotChange/ReviewFilters';
// <<< [45]

const BASE = '/slot-change-review'; // check the mount path in backend/src/app.js
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e4e7eb' };

function slotText(slot) {
  if (!slot) return '-';
  const type = slot.type ? slot.type.charAt(0).toUpperCase() + slot.type.slice(1) : '';
  return `${type} G${slot.groupNumber ?? '?'} ${slot.day || ''} ${slot.startTime || ''}-${slot.endTime || ''}`.trim();
}

function toQueryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

// Owner: M5 | Reqs 43, 44, 45 - slot-change requests for review.
export default function SlotChangeRequests() {
  const [data, setData] = useState({ requests: [], options: { advisors: [], courses: [] } });
  const [applied, setApplied] = useState({}); // the search and filters currently in effect
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get(`${BASE}${toQueryString(applied)}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [applied]);

  const onApply = (patch) => setApplied((current) => ({ ...current, ...patch }));

  return (
    <div>
      <h1>Slot-change requests</h1>

      {/* >>> [44] */}
      <ReviewSearch value={applied.search || ''} onApply={onApply} />
      {/* <<< [44] */}
      {/* >>> [45] */}
      <ReviewFilters applied={applied} options={data.options} onApply={setApplied} />
      {/* <<< [45] */}

      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {loading && <p>Loading requests...</p>}
      {!loading && !error && data.requests.length === 0 && <p>No slot-change requests found.</p>}

      {!loading && !error && data.requests.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                {['Student', 'Course', 'Current slot', 'Requested slot', 'Status', 'Submitted', 'Advisor', ''].map((h) => (
                  <th key={h} style={cell}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={r.id}>
                  <td style={cell}>{r.student ? `${r.student.fullName} (${r.student.studentId})` : '-'}</td>
                  <td style={cell}>{r.course ? r.course.code : '-'}</td>
                  <td style={cell}>{slotText(r.currentSlot)}</td>
                  <td style={cell}>{slotText(r.requestedSlot)}</td>
                  <td style={cell}>{r.status}</td>
                  <td style={cell}>{r.submittedAt ? new Date(r.submittedAt).toLocaleString() : '-'}</td>
                  <td style={cell}>{r.advisor ? r.advisor.fullName : '-'}</td>
                  <td style={cell}>
                    {/* M7's details page (Req 46). Confirm its route with M7. */}
                    <Link to={`/slot-change-requests/${r.id}`}>Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}