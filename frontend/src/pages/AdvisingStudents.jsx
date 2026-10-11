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
  workflowStatus: '',
};

const WORKFLOW_STATUSES = [
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
];

export default function AdvisingStudents() {
  const { user } = useAuth();
  const [students, setStudents] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scheduleStudent, setScheduleStudent] = useState(null);

  // A "View schedule" button next to each name opens that student's schedule popup
  const columns = withViewScheduleButton(DEFAULT_COLUMNS, setScheduleStudent);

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

  return (
    <div>
      <h1>Advising Students</h1>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          margin: '1rem 0',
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

    {advisors.map((advisor) => (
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
          Workflow Status{' '}
          <select
            name="workflowStatus"
            value={filters.workflowStatus}
            onChange={handleChange}
          >
            <option value="">All</option>
            {WORKFLOW_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>

        <button type="button" onClick={clearFilters}>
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