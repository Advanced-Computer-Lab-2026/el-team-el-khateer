import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { egp, formatDate } from './extraHoursLabels'; // M2's shared helpers

// Owner: M3 - requirement 97: the advising student views their extra-hours payment and deferred-charge
// history, including each record's settlement option and status (all requests, newest first).

const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

export default function SettlementHistory() {
  const [records, setRecords] = useState(null); // null = still loading
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true; // ignore a late answer if the page already changed
    api
      .get('/extra-hours-student/mine/settlements')
      .then((data) => active && setRecords(data.records))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  return (
    <section style={{ marginTop: '0.9rem' }}>
      <h3>Payment and installment history</h3>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && records === null && <p>Loading your payment history...</p>}
      {!error && records && records.length === 0 && <p>No payments or installment charges yet.</p>}

      {!error && records && records.length > 0 && (
        <table>
          <thead>
            <tr>
              <th style={cell}>Date</th>
              <th style={cell}>Request</th>
              <th style={cell}>Settlement option</th>
              <th style={cell}>Method</th>
              <th style={cell}>Amount</th>
              <th style={cell}>Status</th>
              <th style={cell}>Details</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r._id}>
                <td style={cell}>{formatDate(r.date)}</td>
                <td style={cell}>
                  {r.request ? `${r.request.term || ''} · ${r.request.courses}` : '—'}
                </td>
                <td style={cell}>{r.settlementOption}</td>
                <td style={cell}>{r.method || '—'}</td>
                <td style={cell}>{egp(r.amount)}</td>
                <td style={cell}>{r.status}</td>
                <td style={cell}>{r.details || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}