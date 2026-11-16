import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

const OPTION_LABEL = { pay_now: 'Pay now', defer: 'Add to next installment' };

// Owner: M4 - req 98. M8 adds search (req 99) and filters (req 100) above the table.
// Clicking a row opens /financial-records/:id (M7's details page, req 101).
export default function FinancialRecords() {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Req 99: what the user is typing, and the search that is currently applied.
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const url = search ? `/financial-records?search=${encodeURIComponent(search)}` : '/financial-records';
    api
      .get(url)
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
  }, [search]);

  const open = (record) => navigate(`/financial-records/${record.id}`);

  function submitSearch(e) {
    e.preventDefault();
    setSearch(searchText.trim());
  }

  function clearSearch() {
    setSearchText('');
    setSearch('');
  }

  return (
    <div>
      <h1>Financial records</h1>

      {/* Req 99: search by student ID, request ID, transaction reference or deferred-charge reference. */}
      <form onSubmit={submitSearch} style={{ marginBottom: '1rem' }}>
        <label>
          Search{' '}
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Student ID, request ID, transaction or deferred-charge reference"
            style={{ width: 420, maxWidth: '100%' }}
          />
        </label>{' '}
        <button type="submit">Search</button>{' '}
        <button type="button" onClick={clearSearch} disabled={!search && !searchText}>
          Clear
        </button>
      </form>

      {loading && <p>Loading financial records...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && records.length === 0 && (
        <p>{search ? `No financial records match "${search}".` : 'No financial records yet.'}</p>
      )}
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