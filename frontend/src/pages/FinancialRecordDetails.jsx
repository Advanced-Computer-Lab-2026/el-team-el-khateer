import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import RefundCancelButton from '../components/RefundCancelButton'; // M8, req 102
import CancelRequestButton from '../components/CancelRequestButton'; // req 102: cancel the approved request first
import ReversalHistory from '../components/ReversalHistory'; // req 102: reversal history

const OPTION_LABELS = { pay_now: 'Pay now', defer: 'Add to next installment' };
const formatDate = (date) => (date ? new Date(date).toLocaleString() : '-');

// Owner: M7 - requirement 101. M8 (req 102) added the refund / cancel button, a result message and a reload.
export default function FinancialRecordDetails() {
  const { id } = useParams();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0); // M8: bumped after a refund / cancel to reload the record
  const [notice, setNotice] = useState(''); // M8: result message shown after a refund / cancel

  useEffect(() => {
    let cancelled = false;
    // M8: only the first load clears the page, so the notice stays visible after a reload.
    if (reloadKey === 0) {
      setLoading(true);
      setRecord(null);
    }
    setError('');

    api
      .get(`/financial-record-details/${encodeURIComponent(id)}`)
      .then((data) => {
        if (!cancelled) setRecord(data);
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
  }, [id, reloadKey]);

  const onReversalDone = (message) => {
    setNotice(message);
    setReloadKey((k) => k + 1);
  };

  return (
    <div>
      <p><Link to="/financial-records">← Back to financial records</Link></p>
      <h1>Financial record details</h1>

      {loading && <p>Loading financial record...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#067647' }}>{notice}</p>}

      {!loading && !error && record && (
        <section>
          <h2>{record.kind === 'payment' ? 'Payment' : 'Deferred charge'}</h2>
          <table>
            <tbody>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Student</th><td>{record.student?.fullName || '-'}{record.student?.studentId ? ` (${record.student.studentId})` : ''}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Request</th><td>{record.request}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Amount</th><td>{record.amount} {record.currency}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Settlement option</th><td>{OPTION_LABELS[record.option] || record.option}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Status</th><td>{record.status}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Reference</th><td>{record.reference}</td></tr>
              <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Date</th><td>{formatDate(record.date)}</td></tr>
              {record.kind === 'payment' && (
                <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Payment method</th><td>{record.method || '-'}</td></tr>
              )}
              {record.kind === 'deferred' && (
                <tr><th style={{ textAlign: 'left', paddingRight: 16 }}>Installment</th><td>{record.installment || '-'}</td></tr>
              )}
            </tbody>
          </table>

          {/* Req 102: first cancel the approved request (reason required), then refund / cancel the charge. */}
          <CancelRequestButton record={record} onDone={onReversalDone} />
          <RefundCancelButton record={record} onDone={onReversalDone} />
          <ReversalHistory requestId={record.request} reloadKey={reloadKey} />
        </section>
      )}
    </div>
  );
}