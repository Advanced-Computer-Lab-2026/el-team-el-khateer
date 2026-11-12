import { useState } from 'react';

// Owner: M8 - req 94: download the payment receipt (PDF) of a paid extra-hours request, or the
// deferral confirmation of a deferred one (clearly labelled NOT PAID in the PDF).
// The api client only reads JSON, so this calls fetch itself with the same token.
export default function ReceiptDownload({ requestId, settlementStatus }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (settlementStatus !== 'paid' && settlementStatus !== 'deferred') return null;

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
      <button type="button" onClick={download} disabled={busy}>
        {busy ? 'Preparing...' : settlementStatus === 'paid' ? 'Download receipt (PDF)' : 'Download deferral confirmation (PDF)'}
      </button>
      {error && <span role="alert" style={{ color: '#b42318' }}> {error}</span>}
    </span>
  );
}