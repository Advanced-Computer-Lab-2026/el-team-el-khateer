import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import StudentTable, { DEFAULT_COLUMNS } from '../components/StudentTable';
import StudentSchedulePopup from '../components/schedule/StudentSchedulePopup';
import { withViewScheduleButton } from '../components/schedule/ViewScheduleButton';

const EMPTY_FILTERS = {
  search: '',
  advisor: '',
  major: '',
  advisingReason: '',
  workflowStatus: '',
  blockingStep: '',
  pendingRequest: '',
};

const NO_OPTIONS = {
  advisingReasons: [],
  pendingRequestTypes: [],
  workflowStatuses: [],
  blockingSteps: [],
};

// Req 50-53 (Advisor): every advising student, with search and combinable filters.
export default function AdvisingStudents() {
  const { user } = useAuth();
  const [students, setStudents] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [advisors, setAdvisors] = useState([]);
  const [options, setOptions] = useState(NO_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scheduleStudent, setScheduleStudent] = useState(null);

  // The pending-request column shows which requests are waiting for a decision (req 52 filter)
  const typeLabel = Object.fromEntries(options.pendingRequestTypes.map((t) => [t.value, t.label]));
  const columns = [
    ...withViewScheduleButton(DEFAULT_COLUMNS, setScheduleStudent).filter((c) => c.key !== 'studentType'),
    {
      key: 'pendingRequestTypes',
      label: 'Pending Requests',
      render: (s) =>
        s.pendingRequestTypes && s.pendingRequestTypes.length
          ? s.pendingRequestTypes.map((t) => typeLabel[t] || t).join(', ')
          : '—',
    },
  ];

  useEffect(() => {
    api
      .get('/advising-students/filter-options')
      .then(setOptions)
      .catch(() => setOptions(NO_OPTIONS));
  }, []);

  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        setLoading(true);

        const params = new URLSearchParams();

        Object.entries(filters).forEach(([key, value]) => {
          if (value && value.trim()) {
            params.set(key, value.trim());
          }
        });

        const queryString = params.toString();

        const data = await api.get(
          `/advising-students${queryString ? `?${queryString}` : ''}`
        );

        if (cancelled) return;

        setStudents(data);
        setError('');

        // Build advisor options from the unfiltered list.
        if (!queryString) {
          const advisorMap = new Map();

          data.forEach((student) => {
            if (student.advisor) {
              advisorMap.set(student.advisor._id, student.advisor);
            }
          });

          setAdvisors([...advisorMap.values()]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters]);

  const handleChange = (event) => {
    setFilters({
      ...filters,
      [event.target.name]: event.target.value,
    });
  };

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
  };

  const handleSelect = (student) => {
    window.location.href = `/students/${encodeURIComponent(student.studentId)}`;
  };

  const filtering = Object.values(filters).some(Boolean);

  return (
    <div>
      <h1>Advising Students</h1>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          margin: '0.5rem 0',
        }}
      >
        <input
          name="search"
          type="search"
          placeholder="Search by student ID, name or email"
          value={filters.search}
          onChange={handleChange}
          style={{ minWidth: '280px' }}
        />

        <label>
          Advisor{' '}
          <select
            name="advisor"
            value={filters.advisor}
            onChange={handleChange}
          >
            <option value="">All</option>

            {user && (
              <option value={user._id}>
                My assigned students
              </option>
            )}

            {advisors
              .filter((advisor) => !user || advisor._id !== user._id)
              .map((advisor) => (
                <option key={advisor._id} value={advisor._id}>
                  {advisor.fullName}
                </option>
              ))}
          </select>
        </label>

        <label>
          Major{' '}
          <select
            name="major"
            value={filters.major}
            onChange={handleChange}
          >
            <option value="">All</option>
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>

        <label>
          Advising reason{' '}
          <select
            name="advisingReason"
            value={filters.advisingReason}
            onChange={handleChange}
          >
            <option value="">All</option>
            {options.advisingReasons.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          Workflow status{' '}
          <select
            name="workflowStatus"
            value={filters.workflowStatus}
            onChange={handleChange}
          >
            <option value="">All</option>
            {options.workflowStatuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>

        <label>
          Blocking step{' '}
          <select
            name="blockingStep"
            value={filters.blockingStep}
            onChange={handleChange}
          >
            <option value="">All</option>
            {options.blockingSteps.map((step) => (
              <option key={step} value={step}>
                {step}
              </option>
            ))}
          </select>
        </label>

        <label>
          Pending request{' '}
          <select
            name="pendingRequest"
            value={filters.pendingRequest}
            onChange={handleChange}
          >
            <option value="">All</option>
            {options.pendingRequestTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>

        <button type="button" onClick={clearFilters} disabled={!filtering}>
          Clear filters
        </button>
      </div>

      {loading && <p>Loading advising students...</p>}

      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <StudentTable
          students={students}
          columns={columns}
          onSelect={handleSelect}
        />
      )}

      <StudentSchedulePopup
        student={scheduleStudent}
        onClose={() => setScheduleStudent(null)}
      />
    </div>
  );
}
