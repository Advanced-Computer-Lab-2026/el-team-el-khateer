import { useEffect, useState } from 'react';

// Owner: M8 | Requirement 89 - view wallet balance and transaction history
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

function getToken() {
  // CHECK: use the same key your login code saves the token under
  return localStorage.getItem('token');
}

function formatDate(value) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function Wallet() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadWallet() {
      try {
        const res = await fetch(`${API_URL}/api/wallet`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Could not load wallet');
        setBalance(data.balance);
        setTransactions(data.transactions);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadWallet();
  }, []);

  if (loading) return <p>Loading wallet...</p>;
  if (error) return <p style={{ color: 'crimson' }}>{error}</p>;

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto', padding: 14 }}>
      <h1>My Wallet</h1>

      <div
        style={{
          background: 'var(--surface-2)',
          borderRadius: 12,
          padding: 12,
          marginBottom: 12,
        }}
      >
        <div style={{ fontSize: 14, color: 'var(--ink-2)' }}>Current balance</div>
        <div style={{ fontSize: 36, fontWeight: 700 }}>{balance} EGP</div>
      </div>

      <h2>Transaction history</h2>

      {transactions.length === 0 ? (
        <p>No transactions yet.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
              <th style={{ padding: 8 }}>Date</th>
              <th style={{ padding: 8 }}>Type</th>
              <th style={{ padding: 8 }}>Related request / payment</th>
              <th style={{ padding: 8 }}>Amount</th>
              <th style={{ padding: 8 }}>Balance after</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => {
              const isRefund = t.type === 'refund';
              return (
                <tr key={t._id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: 8 }}>{formatDate(t.date)}</td>
                  <td style={{ padding: 8 }}>{isRefund ? 'Refund credit' : 'Payment debit'}</td>
                  <td style={{ padding: 8 }}>{t.relatedTo}</td>
                  <td
                    style={{
                      padding: 8,
                      fontWeight: 600,
                      color: isRefund ? 'green' : 'crimson',
                    }}
                  >
                    {isRefund ? '+' : '-'}
                    {t.amount}
                  </td>
                  <td style={{ padding: 8 }}>{t.balanceAfter}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}