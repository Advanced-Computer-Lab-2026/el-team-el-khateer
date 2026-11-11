import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { egp, formatDate } from '../components/extraHours/extraHoursLabels'; // M2's shared helpers

// Owner: M3 - requirement 88: an advising student views a Coordinator-approved extra-hours request
// with its courses, credit hours, price per hour, subtotals and total cost.
// Requirement 95: the status and decision history of the request.
// (Reqs 90, 92, 97 come in later branches. Styling comes in the UI/UX phase.)

const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

// Req 95: one line per event, oldest first (Requested -> Approved/Rejected -> payment or installment).
function History({ events }) {
  return (
    <table>
      <thead>
        <tr>
          <th style={cell}>Date</th>
          <th style={cell}>Action</th>
          <th style={cell}>By</th>
          <th style={cell}>Details</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e, i) => (
          <tr key={i}>
            <td style={cell}>{formatDate(e.at)}</td>
            <td style={cell}>{e.action}</td>
            <td style={cell}>{e.by || '—'}</td>
            <td style={cell}>{e.detail || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Req 88: the itemized cost of one request, then its status and history (req 95).
function RequestDetails({ request }) {
  return (
    <div>
      <h3>
        Extra hours for {request.term ? `${request.term.season} ${request.term.academicYear}` : 'this term'}
      </h3>
      <p>
        <strong>Status:</strong> {request.statusLabel}
      </p>
      {request.status === 'pending' && (
        <p>The coordinator has not decided yet. The cost below is confirmed when the request is approved.</p>
      )}

      <h4>Courses and cost</h4>
      <table>
        <thead>
          <tr>
            <th style={cell}>Course</th>
            <th style={cell}>Name</th>
            <th style={cell}>Credit hours</th>
            <th style={cell}>Extra hours</th>
            <th style={cell}>Kind</th>
            <th style={cell}>Price per hour</th>
            <th style={cell}>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {request.courses.map((c) => (
            <tr key={c.code}>
              <td style={cell}>{c.code}</td>
              <td style={cell}>{c.name}</td>
              <td style={cell}>{c.creditHours}</td>
              <td style={cell}>{c.hours}</td>
              <td style={cell}>{c.repeated ? 'Repeated' : 'New'}</td>
              <td style={cell}>{egp(c.pricePerHour)}</td>
              <td style={cell}>{egp(c.subtotal)}</td>
            </tr>
          ))}
          <tr>
            <th style={cell}>Total</th>
            <td style={cell} />
            <td style={cell} />
            <th style={cell}>{request.hours}</th>
            <td style={cell} />
            <td style={cell} />
            <th style={cell}>{egp(request.total)}</th>
          </tr>
        </tbody>
      </table>

      <h4>Status and decision history</h4>
      <History events={request.history} />
    </div>
  );
}

export default function MyExtraHours() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [requests, setRequests] = useState(null); // null = still loading
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdvising) return; // the menu item is shown to all students
    api
      .get('/extra-hours-student/mine')
      .then((data) => {
        setRequests(data.requests);
        if (data.requests.length > 0) setSelectedId(data.requests[0]._id); // newest first
      })
      .catch((err) => setError(err.message));
  }, [isAdvising]);

  if (!isAdvising) {
    return (
      <div>
        <h2>My extra hours</h2>
        <p>Extra credit hours are requested by advisors for advising students only.</p>
      </div>
    );
  }

  const selected = requests && requests.find((r) => r._id === selectedId);

  return (
    <div>
      <h2>My extra hours</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && requests === null && <p>Loading your extra-hours requests...</p>}
      {!error && requests && requests.length === 0 && (
        <p>You have no extra-hours requests. Your advisor can request extra hours for you if you need them.</p>
      )}

      {!error && requests && requests.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                <th style={cell}>Submitted</th>
                <th style={cell}>Term</th>
                <th style={cell}>Hours</th>
                <th style={cell}>Total</th>
                <th style={cell}>Status</th>
                <th style={cell} />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r._id} style={r._id === selectedId ? { fontWeight: 'bold' } : undefined}>
                  <td style={cell}>{formatDate(r.createdAt)}</td>
                  <td style={cell}>{r.term ? `${r.term.season} ${r.term.academicYear}` : '—'}</td>
                  <td style={cell}>{r.hours}</td>
                  <td style={cell}>{egp(r.total)}</td>
                  <td style={cell}>{r.statusLabel}</td>
                  <td style={cell}>
                    <button type="button" onClick={() => setSelectedId(r._id)} disabled={r._id === selectedId}>
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected && <RequestDetails request={selected} />}
        </>
      )}
    </div>
  );
}