import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import MandatoryCandidates from '../components/MandatoryCandidates';
import TranscriptTable from '../components/TranscriptTable';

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
    <form onSubmit={handleSearch}>
      <label>
        Student ID{' '}
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="e.g. 64-10001"
        />
      </label>{' '}
      <button type="submit">View history</button>
    </form>
  );

  if (loading) {
    return (
      <div>
        <h1>Academic History</h1>
        {studentSearch}
        <p>Loading academic history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1>Academic History</h1>
        {studentSearch}
        <p>{error}</p>
      </div>
    );
  }

  if (!history) {
    return (
      <div>
        <h1>Academic History</h1>
        {studentSearch}
        <p>
          {isStudent
            ? 'No academic history found.'
            : "Enter an advising student's ID to view their academic history."}
        </p>
      </div>
    );
  }

  const { student, completedCourses, currentCourses, remainingCourses } = history;

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>Academic History</h1>
          <p>
            {isStudent
              ? 'View your academic progress and remaining courses.'
              : `Academic progress and remaining courses for ${student.fullName}.`}
          </p>
        </div>
      </div>

      {studentSearch}

      {/* Student Information */}
      <section>
        <h2>Student Information</h2>

        <p>
          <strong>Name:</strong> {student.fullName}
        </p>

        <p>
          <strong>Student ID:</strong> {student.studentId}
        </p>

        <p>
          <strong>Major:</strong> {student.major}
        </p>

        <p>
          <strong>GPA:</strong> {student.gpa ?? 'N/A'}
        </p>

        <p>
          <strong>Current Semester:</strong> {student.currentSemester ?? 'N/A'}
        </p>

        <p>
          <strong>Completed Hours:</strong> {history.completedHours}
        </p>

        <p>
          <strong>Advisor:</strong>{' '}
          {student.advisor?.fullName || 'No advisor assigned'}
        </p>
      </section>

      {/* Completed Courses */}
      <section>
        <h2>Completed Courses</h2>

        {completedCourses.length === 0 ? (
          <p>No completed courses.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Course</th>
                <th>Name</th>
                <th>Credit Hours</th>
                <th>Grade</th>
                <th>Term</th>
              </tr>
            </thead>

            <tbody>
              {completedCourses.map((item) => (
                <tr key={`${item.course._id}-${item.term?._id}`}>
                  <td>{item.course.code}</td>
                  <td>{item.course.name}</td>
                  <td>{item.course.creditHours}</td>
                  <td>{item.grade}</td>
                  <td>
                    {item.term
                      ? `${item.term.season} ${item.term.academicYear}`
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Current Courses */}
      <section>
        <h2>Current Courses</h2>

        {currentCourses.length === 0 ? (
          <p>No current courses.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Course</th>
                <th>Name</th>
                <th>Credit Hours</th>
                <th>Term</th>
              </tr>
            </thead>

            <tbody>
              {currentCourses.map((item) => (
                <tr key={`${item.course._id}-${item.term?._id}`}>
                  <td>{item.course.code}</td>
                  <td>{item.course.name}</td>
                  <td>{item.course.creditHours}</td>
                  <td>
                    {item.term
                      ? `${item.term.season} ${item.term.academicYear}`
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Mandatory-Course Candidates (advisors and coordinators only) */}
      {!isStudent && <MandatoryCandidates studentId={student.studentId} />}

      {/* Remaining Courses */}
      <section>
        <h2>Remaining Courses</h2>

        {remainingCourses.length === 0 ? (
          <p>No remaining courses.</p>
        ) : (
          <>
          <p>
            <strong>Remaining Hours:</strong> {history.remainingHours} ({remainingCourses.length} courses)
          </p>
          <table>
            <thead>
              <tr>
                <th>Semester</th>
                <th>Course</th>
                <th>Name</th>
                <th>Type</th>
                <th>Credit Hours</th>
                <th>Prerequisites</th>
                <th>Offering Seasons</th>
              </tr>
            </thead>

            <tbody>
              {remainingCourses.map((course) => (
                <tr key={course._id}>
                  <td>{course.recommendedSemester ?? 'N/A'}</td>
                  <td>{course.code}</td>
                  <td>{course.name}</td>
                  <td>{course.type}</td>
                  <td>{course.creditHours}</td>

                  <td>
                    {course.prerequisites?.length
                      ? course.prerequisites
                          .map((prerequisite) => prerequisite.code)
                          .join(', ')
                      : 'None'}
                  </td>

                  <td>
                    {course.offeringSeasons?.length
                      ? course.offeringSeasons.join(', ')
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </section>

      {/* Transcript by attended academic year + PDF download (reqs 55, 56) */}
      <TranscriptTable studentId={student.studentId} />
    </div>
  );
}