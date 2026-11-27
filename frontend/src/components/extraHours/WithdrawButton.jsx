import { useState } from 'react';
import { api } from '../../api/client';
import { confirmDialog } from '../confirmDialog';

// Req 96: the advisor who made an extra-hours request withdraws it while it is still pending.
// The server decides (only the requesting advisor, only a pending request); this just asks and reports.
export default function WithdrawButton({ requestId, onWithdrawn }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const withdraw = async () => {
    if (!(await confirmDialog('Withdraw this extra-hours request? The Coordinator will no longer see it as pending.', { title: 'Withdraw request', confirmLabel: 'Withdraw' }))) return;
    setBusy(true);
    setError('');
    try {
      await api.patch(`/extra-hours/${requestId}/withdraw`);
      onWithdrawn?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={withdraw} disabled={busy}>
        {busy ? 'Withdrawing...' : 'Withdraw request'}
      </button>
      {error && <span role="alert" style={{ color: '#b42318', marginLeft: 8 }}>{error}</span>}
    </>
  );
}
