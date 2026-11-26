import { useState } from 'react';
import { api } from '../api/client';

// Owner: M8 - req 94: view the receipt in the page, or download the payment receipt (PDF) of a paid extra-hours request, or the
// deferral confirmation of a deferred one (clearly labelled NOT PAID in the PDF).
// The api client only reads JSON, so this calls fetch itself with the same token.
export default function ReceiptDownload({ requestId, settlementStatus }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null); // the receipt shown in the page, null = hidden

  if (settlementStatus !== 'paid' && settlementStatus !== 'deferred') return null;

  // Shows the same receipt in the page (GET .../receipt/view). A deferral keeps its NOT PAID label.
  async function toggleView() {
    if (receipt) return setReceipt(null);
    setBusy(true);
    setError('');
    try {
      setReceipt((await api.get(`/extra-hours-payments/${requestId}/receipt/view`)).receipt);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setError('');
    try {
      let token = null;
      try {
        token = localStorage.getItem('token');
      } catch (e) {
        token = null;
      }
      const res = await fetch(`/api/extra-hours-payments/${requestId}/receipt`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || `Request failed (${res.status})`);
      }
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = match ? match[1] : `receipt-${requestId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" onClick={toggleView} disabled={busy}>
        {receipt ? 'Hide' : 'View'} {settlementStatus === 'paid' ? 'receipt' : 'deferral confirmation'}
      </button>{' '}
      <button type="button" onClick={download} disabled={busy}>
        {busy ? 'Preparing...' : settlementStatus === 'paid' ? 'Download receipt (PDF)' : 'Download deferral confirmation (PDF)'}
      </button>
      {error && <span role="alert" style={{ color: '#b42318' }}> {error}</span>}
      {receipt && <ReceiptView receipt={receipt} />}
    </span>
  );
}

// The receipt as a page section: same content as the PDF. Not-paid receipts are labelled in red.
function ReceiptView({ receipt }) {
  const money = (n) => `${Number(n).toFixed(2)} ${receipt.currency}`;
  return (
    <section
      aria-label={receipt.title}
      style={{ display: 'block', marginTop: 12, padding: 12, border: '1px solid var(--border-strong)', borderRadius: 8, maxWidth: 560, textAlign: 'left' }}
    >
      <h3 style={{ marginTop: 0 }}>{receipt.title}</h3>
      <p style={{ fontWeight: 700, color: receipt.notPaid ? '#b42318' : '#067647' }}>{receipt.statusLabel}</p>
      <table>
        <tbody>
          {receipt.rows.map(([label, value]) => (
            <tr key={label}>
              <th style={{ textAlign: 'left', paddingRight: 16 }}>{label}</th>
              <td>{String(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ marginBottom: 4 }}><strong>Courses</strong></p>
      <ul style={{ marginTop: 0 }}>
        {receipt.courses.map((c) => (
          <li key={c.code}>{c.code} - {c.name}: {c.hours} extra hour(s) x {money(c.pricePerHour)} = {money(c.amount)}</li>
        ))}
      </ul>
      <p><strong>Total: {money(receipt.amount)}</strong></p>
      {receipt.note && <p>{receipt.note}</p>}
    </section>
  );
}
