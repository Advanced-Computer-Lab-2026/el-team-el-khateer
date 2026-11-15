import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

const OPTION_LABEL = { pay_now: 'Pay now', defer: 'Add to next installment' };

// Owner: M4 - req 98. M8 adds search and filters (reqs 99, 100) above the table.
// Clicking a row opens /financial-records/:id (M7's details page, req 101).
export default function FinancialRecords() {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .get('/financial-records')
      .then((data) => {
        if (!cancelled) setRecords(data);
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
  }, []);

  const open = (record) => navigate(`/financial-records/${record.id}`);

  return (
    <div>
      <h1>Financial records</h1>
      {loading && <p>Loading financial records...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && records.length === 0 && <p>No financial records yet.</p>}
      {!loading && !error && records.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Request</th>
                <th>Amount</th>
                <th>Settlement option</th>
                <th>Reference</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => open(r)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') open(r);
                  }}
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    {r.student ? r.student.fullName : '-'}
                    {r.student && r.student.studentId ? ` (${r.student.studentId})` : ''}
                  </td>
                  <td>{r.request}</td>
                  <td>
                    {r.amount} {r.currency}
                  </td>
                  <td>{OPTION_LABEL[r.option] || r.option}</td>
                  <td>{r.reference}</td>
                  <td>{r.date ? new Date(r.date).toLocaleString() : '-'}</td>
                  <td>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}