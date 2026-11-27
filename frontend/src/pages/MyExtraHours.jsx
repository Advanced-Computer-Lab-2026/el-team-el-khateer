import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { egp, formatDate } from '../components/extraHours/extraHoursLabels'; // M2's shared helpers
import { HistoryTable } from '../components/extraHours/ExtraHoursHistory'; // req 95 history table
import SettlementChoice from '../components/extraHours/SettlementChoice'; // req 90 pay now / next installment
import ReceiptDownload from '../components/ReceiptDownload'; // M8, req 94: receipt of a paid or deferred request
import SettlementHistory from '../components/extraHours/SettlementHistory'; // req 97 payment + installment history

// Owner: M3 - requirement 88: an advising student views a Coordinator-approved extra-hours request
// with its courses, credit hours, price per hour, subtotals and total cost.
// Requirement 95: the status and decision history of the request.
// Requirement 90: choose to pay now or add the amount to the next installment.
// Requirement 92: confirm adding the amount to the next installment. 
// Requirement 97: payment and installment history.
// (Styling comes in the UI/UX phase.)

const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

// Req 88: the itemized cost of one request, then its status and history (req 95).
function RequestDetails({ request, onChanged }) {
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

      <SettlementChoice request={request} onChanged={onChanged} />

      {/* M8, req 94: shows a button only when the request is paid or deferred. */}
      <p>
        <ReceiptDownload requestId={request._id} settlementStatus={request.settlementStatus} />
      </p>

      <h4>Status and decision history</h4>
      <HistoryTable events={request.history} />
    </div>
  );
}

export default function MyExtraHours() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Non-functional requirement: never rely on the browser's back button.
  // Go back to the previous page in the app, or to Profile if there is none.
  const back = (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))}
      style={{ marginBottom: '0.5rem' }}
    >
      ← Back
    </button>
  );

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
        {back}
        <h2>My extra hours</h2>
        <p>Extra credit hours are requested by advisors for advising students only.</p>
      </div>
    );
  }

  const selected = requests && requests.find((r) => r._id === selectedId);

  // Req 90: after a choice, replace that request in the list with the server's answer.
  function replaceRequest(updated) {
    setRequests((list) => list.map((r) => (r._id === updated._id ? updated : r)));
  }

  return (
    <div>
      {back}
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
                    {r._id === selectedId ? (
                      <span className="pill pill-muted" aria-current="true">Viewing</span>
                    ) : (
                      <button type="button" onClick={() => setSelectedId(r._id)}>
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected && <RequestDetails request={selected} onChanged={replaceRequest} />}
        </>
      )}
      {/* Req 97: all my payments and installment charges. The key reloads it after a choice or confirmation. */}
      {requests && <SettlementHistory key={requests.map((r) => r.settlementStatus).join(',')} />}
    </div>
  );
}