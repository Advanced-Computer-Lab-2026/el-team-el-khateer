import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import MandatoryCandidates from '../components/MandatoryCandidates';

function termLabel(term) {
  return term ? `${term.season} ${term.academicYear}` : 'Unknown term';
}

function gradePill(grade = '') {
  return String(grade).toUpperCase().startsWith('F') ? 'pill pill-bad' : 'pill pill-ok';
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

// Completed courses grouped by the term they were taken in, in the order the API returns them.
function groupByTerm(items) {
  const groups = [];
  for (const item of items) {
    const label = termLabel(item.term);
    let group = groups.find((g) => g.label === label);
    if (!group) {
      group = { label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export default function AcademicHistory() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Advising students always see their own history.
  // Advisors and coordinators choose any advising student by GUC ID (?studentId=64-10001).
  const isStudent = user?.role === 'student';
  const studentId = isStudent ? user?.studentId : searchParams.get('studentId');

  const [searchInput, setSearchInput] = useState(studentId || '');
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadHistory() {
      setHistory(null);
      setError('');

      if (!studentId) {
        if (isStudent) setError('No student ID found for the logged-in user.');
        return;
      }

      setLoading(true);
      try {
        const data = await api.get(`/history/${encodeURIComponent(studentId)}`);
        setHistory(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadHistory();
  }, [studentId, isStudent]);

  function handleSearch(e) {
    e.preventDefault();
    const value = searchInput.trim();
    setSearchParams(value ? { studentId: value } : {});
  }

  const studentSearch = !isStudent && (
    <form className="toolbar" onSubmit={handleSearch}>
      <label>
        Student ID{' '}
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="e.g. 64-10001"
        />
      </label>
      <button type="submit">View history</button>
    </form>
  );

  const heading = (lead) => (
    <>
      <h2>Academic history</h2>
      <p className="page-lead">{lead}</p>
      {studentSearch}
    </>
  );

  const ownLead = 'Your completed, current and remaining courses.';

  if (loading) {
    return (
      <div>
        {heading(isStudent ? ownLead : 'Loading the student history…')}
        <p className="empty-note">Loading academic history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {heading(isStudent ? ownLead : 'Completed, current and remaining courses of an advising student.')}
        <p className="empty-note">{error}</p>
      </div>
    );
  }

  if (!history) {
    return (
      <div>
        {heading(
          isStudent
            ? ownLead
            : "Enter an advising student's ID to see their completed, current and remaining courses."
        )}
        <p className="empty-note">
          {isStudent ? 'No academic history found.' : 'No student selected yet.'}
        </p>
      </div>
    );
  }

  const { student, completedCourses, currentCourses, remainingCourses } = history;
  const completedGroups = groupByTerm(completedCourses);

  return (
    <div>
      {heading(
        isStudent
          ? ownLead
          : `Completed, current and remaining courses for ${student.fullName}.`
      )}

      <div className="stat-row">
        <Stat label="GPA" value={student.gpa ?? 'N/A'} />
        <Stat label="Completed hours" value={history.completedHours} />
        <Stat label="Remaining hours" value={history.remainingHours} />
        <Stat label="Current semester" value={student.currentSemester ?? 'N/A'} />
      </div>

      <div className="stack">
        <section className="panel">
          <h3>Student</h3>
          <dl className="dl">
            <div><dt>Name</dt><dd>{student.fullName}</dd></div>
            <div><dt>Student ID</dt><dd>{student.studentId}</dd></div>
            <div><dt>Major</dt><dd>{student.major || '—'}</dd></div>
            <div><dt>Advisor</dt><dd>{student.advisor?.fullName || 'No advisor assigned'}</dd></div>
          </dl>
          {!isStudent && (
            <div className="panel-actions">
              <Link
                className="btn"
                to={`/student-transcript?studentId=${encodeURIComponent(student.studentId)}`}
              >
                View transcript
              </Link>
            </div>
          )}
        </section>

        <section className="panel">
          <h3>Completed courses <span className="count">{completedCourses.length}</span></h3>
          {completedCourses.length === 0 ? (
            <p className="empty-note">No completed courses.</p>
          ) : (
            <div className="panel-body">
              {completedGroups.map((group, idx) => (
                <details className="term-card" key={group.label} open={idx === completedGroups.length - 1}>
                  <summary className="term-head">
                    <h3>{group.label}</h3>
                    <span className="chip-stat">
                      <strong>
                        {group.items.reduce((sum, i) => sum + (i.course.creditHours || 0), 0)}
                      </strong>{' '}
                      credit hours
                    </span>
                  </summary>
                  <table>
                    <thead>
                      <tr>
                        <th>Course</th>
                        <th>Name</th>
                        <th>Credit hours</th>
                        <th>Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => (
                        <tr key={`${item.course._id}-${item.term?._id}`}>
                          <td style={{ whiteSpace: 'nowrap' }}>{item.course.code}</td>
                          <td>{item.course.name}</td>
                          <td>{item.course.creditHours}</td>
                          <td><span className={gradePill(item.grade)}>{item.grade}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <h3>Current courses <span className="count">{currentCourses.length}</span></h3>
          {currentCourses.length === 0 ? (
            <p className="empty-note">No current courses.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Name</th>
                  <th>Credit hours</th>
                  <th>Term</th>
                </tr>
              </thead>
              <tbody>
                {currentCourses.map((item) => (
                  <tr key={`${item.course._id}-${item.term?._id}`}>
                    <td style={{ whiteSpace: 'nowrap' }}>{item.course.code}</td>
                    <td>{item.course.name}</td>
                    <td>{item.course.creditHours}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{item.term ? termLabel(item.term) : 'N/A'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Mandatory-Course Candidates (advisors and coordinators only) */}
        {!isStudent && <MandatoryCandidates studentId={student.studentId} />}

        <section className="panel">
          <h3>Remaining courses <span className="count">{remainingCourses.length}</span></h3>
          {remainingCourses.length === 0 ? (
            <p className="empty-note">No remaining courses.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Semester</th>
                  <th>Course</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Credit hours</th>
                  <th>Prerequisites</th>
                  <th>Offered in</th>
                </tr>
              </thead>
              <tbody>
                {remainingCourses.map((course) => (
                  <tr key={course._id}>
                    <td>{course.recommendedSemester ?? 'N/A'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{course.code}</td>
                    <td>{course.name}</td>
                    <td>{course.type}</td>
                    <td>{course.creditHours}</td>
                    <td>
                      {course.prerequisites?.length
                        ? course.prerequisites.map((p) => p.code).join(', ')
                        : 'None'}
                    </td>
                    <td>{course.offeringSeasons?.length ? course.offeringSeasons.join(', ') : 'N/A'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
