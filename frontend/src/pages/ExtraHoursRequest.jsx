import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';

// Owner: M2 - requirement 83. An advisor requests extra credit hours for one of their advising students.
// Opened at /extra-hours/new/:studentId (database id or GUC id). The server re-checks every rule and
// calculates the price itself; the totals here are only a preview.
const egp = (n) => `EGP ${Number(n).toLocaleString('en-US')}`;

export default function ExtraHoursRequest() {
  const { studentId } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState({}); // { courseId: requested hours }
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api
      .get(`/extra-hours/student/${encodeURIComponent(studentId)}/options`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setLoadError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const chosen = useMemo(
    () => (data ? data.courses.filter((c) => c._id in selected) : []),
    [data, selected]
  );
  const validHours = (c) => Number.isInteger(selected[c._id]) && selected[c._id] >= 1 && selected[c._id] <= c.creditHours;
  const hoursInvalid = chosen.some((c) => !validHours(c));
  const hours = chosen.reduce((sum, c) => sum + (validHours(c) ? selected[c._id] : 0), 0);
  const amount = chosen.reduce((sum, c) => sum + (validHours(c) ? selected[c._id] * c.pricePerHour : 0), 0);

  // A request is for the extra hours the student is missing for a course, so ticking a course starts
  // at 1 hour; the advisor can raise it up to the course's credit hours.
  function toggle(c) {
    setSelected((s) => {
      const next = { ...s };
      if (c._id in next) delete next[c._id];
      else next[c._id] = 1;
      return next;
    });
  }

  function setHours(id, value) {
    setSelected((s) => ({ ...s, [id]: value === '' ? '' : Number(value) }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/extra-hours', {
        studentId: data.student.id,
        courses: Object.entries(selected).map(([courseId, h]) => ({ courseId, hours: h })),
        reason,
      });
      setCreated(res.request);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <button type="button" onClick={() => navigate(-1)} style={{ marginBottom: '0.5rem' }}>
      ← Back
    </button>
  );

  if (loading) return <p>Loading...</p>;
  if (loadError) {
    return (
      <div>
        {back}
        <h1>Request extra hours</h1>
        <p role="alert" style={{ color: 'crimson' }}>{loadError}</p>
      </div>
    );
  }

  const { student, term, limit, alreadyRequested, hoursLeft, pendingRequest, prices, courses } = data;

  if (created) {
    return (
      <div>
        <h1>Request extra hours</h1>
        <p style={{ color: 'green' }}>
          Request sent to the coordinator: {created.hours} extra hours for {student.fullName}, total {egp(created.amount)}.
        </p>
        <p>The hours become active only after the coordinator approves and the student pays or defers the amount.</p>
        <button type="button" onClick={() => navigate(`/students/${student.id}`)}>Back to student</button>
      </div>
    );
  }

  // Why the form cannot be used, if it cannot.
  let blocked = '';
  if (limit.isProbation) blocked = 'This student is on probation, so extra hours cannot be requested.';
  else if (limit.isSummer) blocked = `Extra hours cannot be requested in a Summer term: the Summer limit is ${limit.maxTotal} hours.`;
  else if (pendingRequest) blocked = `This student already has a pending request (${pendingRequest.hours} hours). Wait for the coordinator's decision.`;
  else if (limit.maxExtra === 0) blocked = `The allowance is already ${limit.allowed} hours, the maximum is ${limit.maxTotal}, so no extra hours are possible.`;
  else if (hoursLeft === 0) blocked = `All ${limit.maxExtra} possible extra hours have already been requested this term.`;

  const over = hours > hoursLeft;

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>Request extra hours</h1>

      <p>
        <strong>{student.fullName}</strong> ({student.studentId}) - {student.major}, semester {student.currentSemester}
        {' | '}GPA {student.gpa ?? '—'} | {limit.isProbation ? 'Probation' : 'Good standing'}
      </p>
      <p>Term: {term.season} {term.academicYear}</p>

      <table style={{ marginBottom: '0.5rem' }}>
        <tbody>
          <tr><td>Allowed hours</td><td><strong>{limit.allowed}</strong>{limit.isProbation && ` (${limit.standard} reduced for probation)`}</td></tr>
          <tr>
            <td>Graduating within a year</td>
            <td>
              {limit.graduatingWithinYear ? 'Yes' : 'No'} - {limit.remainingHours} hours still missing
              {limit.neededElectives > 0 && ` (including ${limit.neededElectives} of the 4 electives)`}
              {limit.graduatingWithinYear ? ' fit' : ' do not fit'} in one Winter (34), one Spring (34) and one Summer (10)
            </td>
          </tr>
          <tr><td>Maximum extra hours</td><td>{limit.maxExtra} (total may not exceed {limit.maxTotal}{!limit.graduatingWithinYear && ', +3 at most when not graduating within a year'})</td></tr>
          <tr><td>Already requested this term</td><td>{alreadyRequested}</td></tr>
          <tr><td>Still possible</td><td><strong>{hoursLeft}</strong></td></tr>
          <tr><td>Price per hour</td><td>{egp(prices.new)} new course, {egp(prices.repeated)} repeated course</td></tr>
        </tbody>
      </table>

      {blocked ? (
        <p role="alert" style={{ color: 'crimson' }}>{blocked}</p>
      ) : (
        <form onSubmit={handleSubmit}>
          <h2>Courses</h2>
          <p>
            <small>
              The student's remaining courses that run in {term.season} ({term.season === 'Winter' ? 'odd' : 'even'} semesters).
              Request only the extra hours the student is missing for a course, from 1 up to its credit hours.
            </small>
          </p>
          {courses.length === 0 ? (
            <p>This student has no remaining courses that run in {term.season}.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
                  <th></th>
                  <th>Course</th>
                  <th>Name</th>
                  <th>Semester</th>
                  <th>Credit hours</th>
                  <th>Requested hours</th>
                  <th>Kind</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => {
                  const isChosen = c._id in selected;
                  return (
                    <tr key={c._id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${c.code}`}
                          checked={isChosen}
                          onChange={() => toggle(c)}
                        />
                      </td>
                      <td>{c.code}</td>
                      <td>{c.name}</td>
                      <td>{c.recommendedSemester ?? '—'}</td>
                      <td>{c.creditHours}</td>
                      <td>
                        {isChosen ? (
                          <input
                            type="number"
                            aria-label={`Requested hours for ${c.code}`}
                            min={1}
                            max={c.creditHours}
                            step={1}
                            value={selected[c._id]}
                            onChange={(e) => setHours(c._id, e.target.value)}
                            style={{ width: 60, borderColor: validHours(c) ? undefined : 'crimson' }}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{c.repeated ? 'Repeated' : 'New'}</td>
                      <td>
                        {isChosen && validHours(c) ? egp(selected[c._id] * c.pricePerHour) : '—'} ({egp(c.pricePerHour)}/h)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <p>
            Selected: <strong>{hours}</strong> extra hours, total <strong>{egp(amount)}</strong>
            {over && <span style={{ color: 'crimson' }}> - more than the {hoursLeft} hours still possible</span>}
            {hoursInvalid && <span style={{ color: 'crimson' }}> - requested hours must be from 1 to the course's credit hours</span>}
          </p>

          <label>
            Reason (shown to the coordinator)
            <br />
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={1000}
              style={{ width: '100%' }}
              required
            />
          </label>

          {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}

          <button type="submit" disabled={busy || hours === 0 || over || hoursInvalid || !reason.trim()}>
            {busy ? 'Sending...' : 'Send request to coordinator'}
          </button>
        </form>
      )}
    </div>
  );
}
