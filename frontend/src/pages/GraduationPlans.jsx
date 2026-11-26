import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, STATUS_LABELS, formatDate } from '../components/graduationPlan/planParts';

// Owner: M4 - requirements 110 (view), 111 (filter by status, advisor, submission date) and 112 (search by
// student ID or advisor name / GUC email). The Coordinator sees every submitted plan. An advisor sees the plans
// they created, including their own private drafts, which are marked as private; nobody else sees those.
const EMPTY = { status: '', advisor: '', from: '', to: '' };

export default function GraduationPlans() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isCoordinator = user?.role === 'coordinator';

  const [filters, setFilters] = useState(EMPTY);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState(''); // search text, applied after typing stops
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(Object.entries({ ...filters, q }).filter(([, v]) => v));
    setLoading(true);
    setError('');
    api
      .get(`/graduation-plan-review${params.toString() ? `?${params}` : ''}`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filters, q]);

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const hasFilters = search || Object.values(filters).some(Boolean);
  const clear = () => {
    setSearch('');
    setFilters(EMPTY);
  };

  const plans = data?.plans || [];
  const open = (id) => navigate(`/graduation-plans/${id}`);

  return (
    <div>
      <h1>Graduation plans</h1>
      <p>
        <small>
          {isCoordinator
            ? 'Submitted graduation plans from all advisors. Private drafts are visible only to the advisor who created them.'
            : 'Your graduation plans. Drafts and plans returned by the Coordinator are private to you.'}
        </small>
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 16 }}>
        <label>
          {isCoordinator ? 'Student ID, advisor name or email' : 'Student ID'}
          <br />
          <input
            type="search"
            placeholder={isCoordinator ? 'e.g. 64-10006 or Hadwa' : 'e.g. 64-10006'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 230 }}
          />
        </label>
        <label>
          Status
          <br />
          <select value={filters.status} onChange={setFilter('status')}>
            <option value="">All</option>
            {(data?.statuses || []).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>
            ))}
          </select>
        </label>
        {isCoordinator && (
          <label>
            Advisor
            <br />
            <select value={filters.advisor} onChange={setFilter('advisor')}>
              <option value="">All</option>
              {(data?.advisors || []).map((a) => (
                <option key={a._id} value={a._id}>{a.fullName}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Submitted from
          <br />
          <input type="date" value={filters.from} onChange={setFilter('from')} />
        </label>
        <label>
          Submitted to
          <br />
          <input type="date" value={filters.to} onChange={setFilter('to')} />
        </label>
        <button type="button" onClick={clear} disabled={!hasFilters}>Clear filters</button>
      </div>

      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      {loading && !data ? (
        <p>Loading graduation plans...</p>
      ) : plans.length === 0 ? (
        <p>{hasFilters ? 'No plans match the search and filters.' : 'There are no graduation plans yet.'}</p>
      ) : (
        <>
          <p>{plans.length} plan{plans.length === 1 ? '' : 's'}</p>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
                <th>Submitted</th>
                <th>Student</th>
                {isCoordinator && <th>Advisor</th>}
                <th>Courses</th>
                <th>Hours</th>
                <th>Status</th>
                <th>Coordinator response</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr
                  key={p._id}
                  onClick={() => open(p._id)}
                  onKeyDown={(e) => e.key === 'Enter' && open(p._id)}
                  tabIndex={0}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                >
                  <td>{p.submittedAt ? formatDate(p.submittedAt) : <em>not submitted</em>}</td>
                  <td>{p.student?.fullName}<br /><small>{p.student?.studentId}</small></td>
                  {isCoordinator && <td>{p.advisor?.fullName}<br /><small>{p.advisor?.email}</small></td>}
                  <td>
                    {p.courseCount}
                    {p.exitExam ? ` + exit exam (${p.exitExam.courseCode})` : ''}
                  </td>
                  <td>{p.totalHours}</td>
                  <td>
                    <StatusBadge status={p.status} />
                    {p.isPrivate && <><br /><small>Private - only you can see this</small></>}
                  </td>
                  <td>{p.decisionNote || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
