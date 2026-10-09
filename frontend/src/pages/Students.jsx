import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import StudentTable, { DEFAULT_COLUMNS } from '../components/StudentTable';
import StudentFilters, { EMPTY_FILTERS } from '../components/StudentFilters';
import StudentSchedulePopup from '../components/schedule/StudentSchedulePopup';
import { linkButton } from '../components/schedule/styles';

// Owner: M4 - requirements 6, 7, 8, 9.
export default function Students() {
  const navigate = useNavigate();
  const [students, setStudents] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [options, setOptions] = useState({
    advisors: [],
    semesters: [],
    blockingSteps: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scheduleStudent, setScheduleStudent] = useState(null);

  // Clicking a student's name opens their schedule popup
  const columns = DEFAULT_COLUMNS.map((c) =>
    c.key === 'fullName'
      ? {
          ...c,
          render: (s) => (
            <button
              type="button"
              style={linkButton}
              onClick={() => setScheduleStudent(s)}
            >
              {s.fullName}
            </button>
          ),
        }
      : c
  );

  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        setLoading(true);

        const params = new URLSearchParams();

        Object.entries(filters).forEach(([k, v]) => {
          if (v && v.trim()) {
            params.set(k, v.trim());
          }
        });

        const qs = params.toString();
        const data = await api.get(`/students${qs ? `?${qs}` : ''}`);

        if (cancelled) return;

        setStudents(data);
        setError('');

        // Build dropdown options once, from the first unfiltered load.
        if (!qs) {
          const advisorMap = new Map();

          data.forEach((s) => {
            if (s.advisor) {
              advisorMap.set(s.advisor._id, s.advisor);
            }
          });

          setOptions({
            advisors: [...advisorMap.values()],
            semesters: [
              ...new Set(
                data
                  .map((s) => s.currentSemester)
                  .filter(Boolean)
              ),
            ].sort((a, b) => a - b),
            blockingSteps: [
              ...new Set(data.map((s) => s.blockingStep)),
            ],
          });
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

  return (
    <div>
      <h1>Students</h1>

      <StudentFilters
        filters={filters}
        onChange={setFilters}
        onClear={() => setFilters(EMPTY_FILTERS)}
        advisors={options.advisors}
        semesters={options.semesters}
        blockingSteps={options.blockingSteps}
      />

      {loading && <p>Loading students...</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <StudentTable
          students={students}
          columns={columns}
          onSelect={(s) => navigate(`/students/${encodeURIComponent(s.studentId)}`)}
        />
      )}

      <StudentSchedulePopup
        student={scheduleStudent}
        onClose={() => setScheduleStudent(null)}
      />
    </div>
  );
}