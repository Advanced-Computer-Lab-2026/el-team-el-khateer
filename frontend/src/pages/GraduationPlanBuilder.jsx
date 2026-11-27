import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { StatusBadge } from '../components/graduationPlan/planParts';
import { confirmDialog } from '../components/confirmDialog';

// Owner: M10 - requirements 103-106 (and 107 submit). An advisor builds a graduation plan for one of their
// advising students: every remaining course goes in one of the three Term Slots (the next Winter, Spring and
// Summer). The page shows each rule as a live warning, but the server checks every rule again on save and submit.
// Save draft keeps an unfinished plan private to the advisor; Submit needs a complete, valid plan.
const cell = { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--border)', verticalAlign: 'top' };

// The same rules as services/graduationPlanValidator.js, for the live warnings only.
function checkLocal(ctx, assignment, exitCourseId) {
  const byId = new Map(ctx.remainingCourses.map((c) => [c._id, c]));
  const hours = ctx.slots.map(() => 0);
  const rules = [];
  const missing = [];

  for (const c of ctx.remainingCourses) {
    const idx = assignment[c._id];
    if (idx === undefined || idx === '') continue;
    const slot = ctx.slots[idx];
    hours[idx] += c.creditHours;
    if (!c.offeringSeasons.includes(slot.season)) rules.push(`${c.code} is not offered in ${slot.season}`);
    for (const p of c.prerequisites) {
      if (!byId.has(p._id) || p._id === exitCourseId) continue;
      const pIdx = assignment[p._id];
      if (pIdx === undefined || pIdx === '') missing.push(`${c.code} needs its prerequisite ${p.code} placed in an earlier term`);
      else if (pIdx >= idx) rules.push(`${c.code} must come after its prerequisite ${p.code}`);
    }
  }
  ctx.slots.forEach((s, i) => {
    if (hours[i] > s.limit) rules.push(`${s.label} has ${hours[i]} credit hours, above its limit of ${s.limit}`);
  });

  const required = ctx.remainingCourses.filter((c) => c.type !== 'elective' && c._id !== exitCourseId);
  const unassigned = required.filter((c) => assignment[c._id] === undefined || assignment[c._id] === '');
  if (unassigned.length) missing.push(`${unassigned.length} remaining course(s) not assigned: ${unassigned.map((c) => c.code).join(', ')}`);
  const electives = ctx.remainingCourses.filter((c) => c.type === 'elective' && assignment[c._id] !== undefined && assignment[c._id] !== '').length;
  if (electives < ctx.electivesNeeded) missing.push(`${ctx.electivesNeeded - electives} more elective(s) must be chosen (${ctx.electivesNeeded} still needed to graduate)`);

  return { hours, rules, missing };
}

export default function GraduationPlanBuilder() {
  const { studentId } = useParams();
  const navigate = useNavigate();

  const [ctx, setCtx] = useState(null);
  const [plan, setPlan] = useState(null); // the advisor's existing plan for this student, if any
  const [assignment, setAssignment] = useState({}); // courseId -> slot index or ''
  const [useExit, setUseExit] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const c = await api.get(`/graduation-plans/student/${encodeURIComponent(studentId)}/context`);
        if (!active) return;
        setCtx(c);
        if (c.plan) {
          const { plan: p } = await api.get(`/graduation-plan-review/${c.plan._id}`);
          if (!active) return;
          setPlan(p);
          const next = {};
          for (const t of p.terms) {
            const idx = c.slots.findIndex((s) => s.label === t.label);
            if (idx >= 0) for (const course of t.courses) next[course.course] = idx;
          }
          setAssignment(next);
          setUseExit(Boolean(p.exitExam));
        }
      } catch (err) {
        if (active) setLoadError(err.message);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [studentId]);

  const exitCourseId = useExit && ctx?.exitExam.failedCourse ? ctx.exitExam.failedCourse._id : null;
  const local = useMemo(() => (ctx ? checkLocal(ctx, assignment, exitCourseId) : null), [ctx, assignment, exitCourseId]);

  const back = (
    <button type="button" onClick={() => navigate(`/students/${encodeURIComponent(studentId)}`)} style={{ marginBottom: '0.5rem' }}>
      &larr; Back to student details
    </button>
  );

  if (loadError) {
    return (
      <div>
        {back}
        <h1>Graduation plan</h1>
        <p role="alert" style={{ color: 'crimson' }}>{loadError}</p>
      </div>
    );
  }
  if (!ctx) return <p>Loading...</p>;

  const readOnly = Boolean(plan && !plan.isEditable);
  const locked = !plan && ctx.lockedBy;

  function body() {
    return {
      studentId: ctx.student._id,
      terms: ctx.slots.map((s) => ({
        season: s.season,
        academicYear: s.academicYear,
        courseIds: ctx.remainingCourses.filter((c) => assignment[c._id] === s.index).map((c) => c._id),
      })),
      ...(useExit && ctx.exitExam.approvedRequest ? { exitExamRequestId: ctx.exitExam.approvedRequest._id } : {}),
    };
  }

  async function save() {
    const saved = plan ? await api.put(`/graduation-plans/${plan._id}`, body()) : await api.post('/graduation-plans', body());
    setPlan(saved.plan);
    return saved;
  }

  async function run(fn) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const saveDraft = () =>
    run(async () => {
      const saved = await save();
      setMessage(
        saved.incomplete.length
          ? 'Saved as a private draft. Still missing before it can be submitted: ' + saved.incomplete.join('; ')
          : 'Saved as a private draft. It is complete and can be submitted.'
      );
    });

  const submit = () =>
    run(async () => {
      const saved = await save();
      await api.post(`/graduation-plan-submit/${saved.plan._id}`);
      navigate(`/graduation-plans/${saved.plan._id}`);
    });

  const remove = () =>
    run(async () => {
      if (!(await confirmDialog('Delete this draft graduation plan?', { title: 'Delete plan', confirmLabel: 'Delete' }))) return;
      await api.delete(`/graduation-plans/${plan._id}`);
      navigate('/graduation-plans');
    });

  return (
    <div style={{ maxWidth: 1240 }}>
      {back}
      <h1>Graduation plan</h1>
      <p>
        <strong>{ctx.student.fullName}</strong> ({ctx.student.studentId}) - {ctx.student.major}, semester {ctx.student.currentSemester}
      </p>
      {plan && <p><strong>Status:</strong> <StatusBadge status={plan.status} /></p>}
      {plan?.status === 'rejected' && plan.decisionNote && (
        <p role="status" style={{ color: 'crimson' }}>
          The Coordinator returned this plan: {plan.decisionNote}. Correct it and submit it again.
        </p>
      )}
      {readOnly && (
        <p role="status">
          This plan is {plan.status} and read-only.{' '}
          <button type="button" onClick={() => navigate(`/graduation-plans/${plan._id}`)}>View plan</button>
        </p>
      )}
      {locked && <p role="alert" style={{ color: 'crimson' }}>This student already has a {ctx.lockedBy} graduation plan, so a new one cannot be created.</p>}

      <h2>Terms and hour limits</h2>
      <ul>
        {ctx.slots.map((s) => (
          <li key={s.index} style={{ color: local.hours[s.index] > s.limit ? 'crimson' : 'inherit' }}>
            <strong>{s.label}</strong>: {local.hours[s.index]} / {s.limit} credit hours
            {s.extra ? ` (${s.standard} standard + ${s.extra} approved extra)` : ` (standard allowance ${s.standard})`}
          </li>
        ))}
      </ul>

      {ctx.exitExam.approvedRequest && ctx.exitExam.failedCourse && (
        <p>
          <label>
            <input type="checkbox" checked={useExit} disabled={readOnly || locked} onChange={(e) => setUseExit(e.target.checked)} />{' '}
            Cover {ctx.exitExam.failedCourse.code} with its approved exit exam (the course then needs no term)
          </label>
        </p>
      )}

      <h2>Remaining courses</h2>
      <p><small>Assign every remaining course to a term. {ctx.electivesNeeded > 0 ? `Choose ${ctx.electivesNeeded} elective(s) - only the electives still needed are required.` : ''}</small></p>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-strong)' }}>
            <th>Course</th>
            <th>Name</th>
            <th>Credit hours</th>
            <th>Prerequisites (remaining)</th>
            <th>Offered in</th>
            <th>Term</th>
          </tr>
        </thead>
        <tbody>
          {ctx.remainingCourses.map((c) => {
            const covered = c._id === exitCourseId;
            const value = covered ? '' : assignment[c._id] ?? '';
            return (
              <tr key={c._id}>
                <td style={cell}>{c.code}{c.failed ? <><br /><small style={{ color: 'crimson' }}>failed</small></> : null}{c.type === 'elective' ? <><br /><small>elective</small></> : null}</td>
                <td style={cell}>{c.name}</td>
                <td style={cell}>{c.creditHours}</td>
                <td style={cell}>{c.prerequisites.filter((p) => ctx.remainingCourses.some((r) => r._id === p._id)).map((p) => p.code).join(', ') || '-'}</td>
                <td style={cell}>{c.offeringSeasons.join(', ')}</td>
                <td style={cell}>
                  {covered ? (
                    <em>Exit exam</em>
                  ) : (
                    <select
                      aria-label={`Term for ${c.code}`}
                      value={value}
                      disabled={readOnly || locked}
                      onChange={(e) => setAssignment((a) => ({ ...a, [c._id]: e.target.value === '' ? '' : Number(e.target.value) }))}
                    >
                      <option value="">{c.type === 'elective' ? 'Not chosen' : 'Not assigned'}</option>
                      {ctx.slots.map((s) => (
                        <option key={s.index} value={s.index} disabled={!c.offeringSeasons.includes(s.season)}>
                          {s.label}{c.offeringSeasons.includes(s.season) ? '' : ' (not offered)'}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {local.rules.length > 0 && (
        <div role="alert" style={{ color: 'crimson' }}>
          <h3>Rules broken</h3>
          <ul>{local.rules.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
      {local.missing.length > 0 && (
        <div style={{ color: '#b26a00' }}>
          <h3>Still missing</h3>
          <ul>{local.missing.map((r) => <li key={r}>{r}</li>)}</ul>
          <small>A draft may be incomplete; a plan can only be submitted when nothing is missing.</small>
        </div>
      )}

      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      {message && <p role="status" style={{ color: 'green' }}>{message}</p>}

      {!readOnly && !locked && (
        <div style={{ marginTop: 8 }}>
          <button type="button" onClick={saveDraft} disabled={busy}>Save draft</button>
          <button type="button" onClick={submit} disabled={busy || local.rules.length > 0 || local.missing.length > 0} style={{ marginLeft: 8 }}>
            Submit to Coordinator
          </button>
          {plan && <button type="button" onClick={remove} disabled={busy} style={{ marginLeft: 8 }}>Delete plan</button>}
        </div>
      )}
    </div>
  );
}
