import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M10 - requirements 65 (view all), 66 (search), 67 (filters) for mandatory-course removal requests.
// Clicking a request opens its details (req 68).
const EMPTY_FILTERS = { search: '', advisor: '', status: '', from: '', to: '' };

const REASON_LABELS = {
  first_makeup: 'Incorrect designation: first makeup',
  second_makeup: 'Incorrect designation: second makeup',
  over_157_hours: 'Deferral: more than 157 hours',
  restricted_pair: 'Deferral: restricted pair',
};
const STATUS_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS = { pending: '#b54708', approved: 'green', rejected: 'crimson' };

const formatDate = (d) => new Date(d).toLocaleString();

export default function MandatoryRemovals() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState(''); // search box, applied after typing stops
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isCoordinator = user?.role === 'coordinator';

  // Wait until typing stops before searching.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, search: search.trim() })), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!isCoordinator) return undefined;
    let cancelled = false;
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    setLoading(true);
    setError('');
    api
      .get(`/mandatory-removals${params.toString() ? `?${params}` : ''}`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filters, isCoordinator]);

  if (!isCoordinator) {
    return (
      <div>
        <h1>Mandatory-course removal requests</h1>
        <p>Only the coordinator can view all mandatory-course removal requests.</p>
      </div>
    );
  }

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const hasFilters = search || Object.entries(filters).some(([k, v]) => k !== 'search' && v);
  const clear = () => {
    setSearch('');
    setFilters(EMPTY_FILTERS);
  };

  const options = data?.filters;
  const requests = data?.requests || [];
  const open = (id) => navigate(`/mandatory-removals/${id}`);

  return (
    <div>
      <h1>Mandatory-course removal requests</h1>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 16 }}>
        <label>
          Search
          <br />
          <input
            type="search"
            placeholder="Student ID, course code, advisor name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 300 }}
          />
        </label>
        <label>
          Advisor
          <br />
          <select value={filters.advisor} onChange={setFilter('advisor')}>
            <option value="">All</option>
            {options?.advisors.map((a) => (
              <option key={a._id} value={a._id}>{a.fullName}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <br />
          <select value={filters.status} onChange={setFilter('status')}>
            <option value="">All</option>
            {(options?.statuses || Object.keys(STATUS_LABELS)).map((v) => (
              <option key={v} value={v}>{STATUS_LABELS[v] || v}</option>
            ))}
          </select>
        </label>
        <label>
          Submitted from
          <br />
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={setFilter('from')} />
        </label>
        <label>
          to
          <br />
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={setFilter('to')} />
        </label>
        <button type="button" onClick={clear} disabled={!hasFilters}>Clear filters</button>
      </div>

      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      {loading && !data ? (
        <p>Loading requests...</p>
      ) : requests.length === 0 ? (
        <p>{hasFilters ? 'No requests match the search and filters.' : 'There are no removal requests yet.'}</p>
      ) : (
        <>
          <p>{requests.length} request{requests.length === 1 ? '' : 's'}. Click a request to open its details.</p>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
                <th>Submitted</th>
                <th>Student</th>
                <th>Course</th>
                <th>Reason</th>
                <th>Advisor</th>
                <th>Term</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr
                  key={r._id}
                  onClick={() => open(r._id)}
                  onKeyDown={(e) => e.key === 'Enter' && open(r._id)}
                  tabIndex={0}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                >
                  <td>{formatDate(r.createdAt)}</td>
                  <td>{r.student?.fullName}<br /><small>{r.student?.studentId}</small></td>
                  <td>{r.courseCode}<br /><small>{r.courseName}</small></td>
                  <td>
                    {REASON_LABELS[r.reasonType] || r.reasonType}
                    {r.pairedCourseCode ? <><br /><small>with {r.pairedCourseCode}</small></> : null}
                  </td>
                  <td>{r.advisor?.fullName}<br /><small>{r.advisor?.email}</small></td>
                  <td>{r.term ? `${r.term.season} ${r.term.academicYear}` : '-'}</td>
                  <td style={{ color: STATUS_COLORS[r.status] }}>{STATUS_LABELS[r.status] || r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
