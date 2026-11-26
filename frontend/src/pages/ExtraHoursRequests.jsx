import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  DECISION_LABELS,
  SETTLEMENT_OPTION_LABELS,
  SETTLEMENT_STATUS_LABELS,
  egp,
  formatDate,
  optionLabel,
} from '../components/extraHours/extraHoursLabels';
import AdvisorExtraHours from '../components/extraHours/AdvisorExtraHours';

// Owner: M2 - requirements 84 (view all), 85 (search by student ID), 86 (filters).
// Requirements 95 and 96: an advisor sees the requests THEY made here (AdvisorExtraHours), with Withdraw.
const EMPTY_FILTERS = { studentId: '', advisor: '', decision: '', settlementOption: '', settlementStatus: '' };

export default function ExtraHoursRequests() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState(''); // student ID box, applied after typing stops
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isCoordinator = user?.role === 'coordinator';

  // Wait until typing stops before searching.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, studentId: search.trim() })), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!isCoordinator) return;
    let cancelled = false;
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    setLoading(true);
    setError('');
    api
      .get(`/extra-hours-review${params.toString() ? `?${params}` : ''}`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filters, isCoordinator]);

  if (user?.role === 'advisor') return <AdvisorExtraHours />; // reqs 95, 96: the requests this advisor made
  if (!isCoordinator) {
    return (
      <div>
        <h1>Extra-hours requests</h1>
        <p>Only the coordinator can view all extra-hours requests.</p>
      </div>
    );
  }

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const hasFilters = search || Object.entries(filters).some(([k, v]) => k !== 'studentId' && v);
  const clear = () => {
    setSearch('');
    setFilters(EMPTY_FILTERS);
  };

  const options = data?.filters;
  const requests = data?.requests || [];
  const open = (id) => navigate(`/extra-hours-requests/${id}`);

  return (
    <div>
      <h1>Extra-hours requests</h1>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 16 }}>
        <label>
          Student ID
          <br />
          <input type="search" placeholder="e.g. 64-10006" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          Requesting advisor
          <br />
          <select value={filters.advisor} onChange={setFilter('advisor')}>
            <option value="">All</option>
            {options?.advisors.map((a) => (
              <option key={a._id} value={a._id}>{a.fullName}</option>
            ))}
          </select>
        </label>
        <label>
          Coordinator decision
          <br />
          <select value={filters.decision} onChange={setFilter('decision')}>
            <option value="">All</option>
            {(options?.decisions || Object.keys(DECISION_LABELS)).map((v) => (
              <option key={v} value={v}>{DECISION_LABELS[v] || v}</option>
            ))}
          </select>
        </label>
        <label>
          Settlement option
          <br />
          <select value={filters.settlementOption} onChange={setFilter('settlementOption')}>
            <option value="">All</option>
            {(options?.settlementOptions || Object.keys(SETTLEMENT_OPTION_LABELS)).map((v) => (
              <option key={v} value={v}>{SETTLEMENT_OPTION_LABELS[v] || v}</option>
            ))}
          </select>
        </label>
        <label>
          Settlement status
          <br />
          <select value={filters.settlementStatus} onChange={setFilter('settlementStatus')}>
            <option value="">All</option>
            {(options?.settlementStatuses || Object.keys(SETTLEMENT_STATUS_LABELS)).map((v) => (
              <option key={v} value={v}>{SETTLEMENT_STATUS_LABELS[v] || v}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={clear} disabled={!hasFilters}>Clear filters</button>
      </div>

      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      {loading && !data ? (
        <p>Loading requests...</p>
      ) : requests.length === 0 ? (
        <p>{hasFilters ? 'No requests match the search and filters.' : 'There are no extra-hours requests yet.'}</p>
      ) : (
        <>
          <p>{requests.length} request{requests.length === 1 ? '' : 's'}</p>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
                <th>Submitted</th>
                <th>Student</th>
                <th>Advisor</th>
                <th>Courses</th>
                <th>Hours</th>
                <th>Cost</th>
                <th>Eligibility</th>
                <th>Decision</th>
                <th>Option</th>
                <th>Settlement</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const failed = r.eligibility.filter((c) => c.passed === false).length;
                return (
                  <tr
                    key={r._id}
                    onClick={() => open(r._id)}
                    onKeyDown={(e) => e.key === 'Enter' && open(r._id)}
                    tabIndex={0}
                    style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                  >
                    <td>{formatDate(r.createdAt)}</td>
                    <td>{r.student?.fullName}<br /><small>{r.student?.studentId}</small></td>
                    <td>{r.advisor?.fullName}</td>
                    <td>{r.courses.map((c) => `${c.code} (${c.hours}h)`).join(', ')}</td>
                    <td>{r.hours}</td>
                    <td>{egp(r.amount)}</td>
                    <td style={{ color: failed ? 'crimson' : 'green' }}>{failed ? `${failed} failed` : 'All passed'}</td>
                    <td>{DECISION_LABELS[r.status] || r.status}</td>
                    <td>{optionLabel(r.settlementOption)}</td>
                    <td>{SETTLEMENT_STATUS_LABELS[r.settlementStatus] || r.settlementStatus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
