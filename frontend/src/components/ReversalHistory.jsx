import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Req 102: the reversal history of one extra-hours request (cancellation, refund, deferred-charge
// cancellation), oldest first. Loaded from GET /api/financial-reversals/:requestId/history.
const LABELS = { request_cancelled: 'Request cancelled', refund: 'Refunded to wallet', cancellation: 'Deferred charge cancelled' };
const cell = { textAlign: 'left', padding: '4px 12px 4px 0' };

export default function ReversalHistory({ requestId, reloadKey }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/financial-reversals/${encodeURIComponent(requestId)}/history`)
      .then((d) => active && setHistory(d.history))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [requestId, reloadKey]);

  return (
    <section style={{ marginTop: '0.75rem' }}>
      <h3>Reversal history</h3>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && history === null && <p>Loading reversal history...</p>}
      {!error && history && history.length === 0 && <p>No cancellation or reversal has been recorded for this request.</p>}
      {!error && history && history.length > 0 && (
        <table>
          <thead>
            <tr>
              <th style={cell}>Date</th>
              <th style={cell}>Action</th>
              <th style={cell}>Amount</th>
              <th style={cell}>By</th>
              <th style={cell}>Details</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h, i) => (
              <tr key={i}>
                <td style={cell}>{new Date(h.at).toLocaleString()}</td>
                <td style={cell}>{LABELS[h.type] || h.type}</td>
                <td style={cell}>{h.amount !== undefined ? `${h.amount} ${h.currency}` : '-'}</td>
                <td style={cell}>{h.by || '-'}</td>
                <td style={cell}>
                  {[h.reason, h.reference && `Reference ${h.reference}`, h.installment].filter(Boolean).join(' · ') || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
