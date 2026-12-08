import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { Segmented, StatusPill, TOPIC_LABELS, formatDay, formatRange, formatTime, muted, srOnly } from '../components/officeHours/shared';

// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// The Coordinator's advising overview for the current term: how many students met an advisor,
// how each advisor is doing (meetings held, no-shows, missing records), and which students
// nobody has met yet, so the Coordinator knows whom to follow up with.

const LOW_ATTENDANCE = 70; // % below which the attendance rate is shown in red
const cell = { padding: '7px 10px' };
const num = { ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

const formatDate = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const FILTERS = [
  { value: 'all', label: 'All', test: () => true },
  { value: 'none', label: 'Nothing booked', test: (s) => s.advisor && !s.hasUpcomingMeeting },
  { value: 'booked', label: 'Meeting booked', test: (s) => s.hasUpcomingMeeting },
  { value: 'noAdvisor', label: 'No advisor', test: (s) => !s.advisor },
];

function Tile({ label, value, hint, tone }) {
  return (
    <div className="stat" style={tone === 'warn' ? { background: '#fee4e2' } : tone === 'ok' ? { background: '#d1fadf' } : undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {hint && <small style={muted}>{hint}</small>}
    </div>
  );
}

// "2 of 3" with a small bar under it
function Progress({ part, whole }) {
  const p = percent(part, whole);
  return (
    <div style={{ minWidth: 90 }}>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        {part} of {whole}
      </span>
      <div
        role="progressbar"
        aria-valuenow={p}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${p}% of assigned students met`}
        style={{ height: 6, marginTop: 4, borderRadius: 99, background: 'var(--chip)', overflow: 'hidden' }}
      >
        <div style={{ width: `${p}%`, height: '100%', background: p >= 50 ? '#12b76a' : 'var(--guc-gold)' }} />
      </div>
    </div>
  );
}

// The meeting list that opens under an advisor's row
const MEETING_FILTERS = [
  { value: 'all', label: 'All', test: () => true },
  { value: 'attended', label: 'Attended', test: (m) => m.state === 'attended' },
  { value: 'no_show', label: 'No-shows', test: (m) => m.state === 'no_show' },
  { value: 'needs_outcome', label: 'Needs outcome', test: (m) => m.state === 'needs_outcome' },
  { value: 'upcoming', label: 'Upcoming', test: (m) => m.state === 'upcoming' },
  { value: 'cancelled', label: 'Cancelled', test: (m) => m.state === 'cancelled' || m.state === 'cancelled_by_student' },
];
// upcoming meetings use the normal "Booked" pill; both kinds of cancellation use the "Cancelled" pill
const PILL = { upcoming: 'booked', cancelled_by_student: 'cancelled' };
const pillFor = (state) => PILL[state] || state;

function NoteBlock({ label, children }) {
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--muted)' }}>{label}</div>
      <div style={{ whiteSpace: 'pre-wrap' }}>{children}</div>
    </div>
  );
}

function MeetingDetails({ advisorName, state, filter, onFilter, onRetry }) {
  if (state.loading) return <p className="empty-note">Loading {advisorName}&apos;s meetings...</p>;
  if (state.error) {
    return (
      <div style={{ padding: 12 }}>
        <p role="alert" className="alert alert-error" style={{ margin: '0 0 8px' }}>{state.error}</p>
        <button type="button" className="btn-sm" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  const meetings = state.meetings || [];
  const active = MEETING_FILTERS.find((f) => f.value === filter);
  const shown = meetings.filter(active.test);
  return (
    <div style={{ padding: '12px 14px', display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <strong>Meetings with {advisorName} this term</strong>
        {meetings.length > 0 && (
        <Segmented
          label={`Filter ${advisorName}'s meetings`}
          value={filter}
          onChange={onFilter}
          options={MEETING_FILTERS.map((f) => ({ value: f.value, label: `${f.label} (${meetings.filter(f.test).length})` }))}
        />
        )}
      </div>
      {meetings.length === 0 ? (
        <p style={{ ...muted, margin: 0 }}>No student has booked a meeting with {advisorName} this term.</p>
      ) : shown.length === 0 ? (
        <p style={{ ...muted, margin: 0 }}>No meetings in this group.</p>
      ) : (
        <table style={{ width: '100%', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--card)' }}>
          <thead>
            <tr>
              <th style={cell}>When</th>
              <th style={cell}>Student</th>
              <th style={cell}>Topic</th>
              <th style={cell}>Outcome</th>
              <th style={cell}>Notes</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m._id}>
                <td style={{ ...cell, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatRange(m)}</td>
                <td style={cell}>
                  {m.student ? (
                    <>
                      <Link to={`/students/${encodeURIComponent(m.student.studentId)}`} style={{ whiteSpace: 'nowrap' }}>{m.student.fullName}</Link>
                      <div><small style={muted}>{m.student.studentId}</small></div>
                    </>
                  ) : (
                    <span style={muted}>Student no longer exists</span>
                  )}
                </td>
                <td style={cell}>
                  {TOPIC_LABELS[m.topic] || '—'}
                  {m.studentNote && <div><small style={muted}>“{m.studentNote}”</small></div>}
                </td>
                <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                  <StatusPill status={pillFor(m.state)} />
                  {m.state === 'cancelled' && <div><small style={muted}>by the advisor</small></div>}
                  {m.state === 'cancelled_by_student' && <div><small style={muted}>by the student</small></div>}
                </td>
                <td style={{ ...cell, minWidth: 240 }}>
                  {m.state === 'cancelled' && m.cancelReason && <NoteBlock label="Cancelled by the advisor">{m.cancelReason}</NoteBlock>}
                  {m.state === 'cancelled_by_student' && (
                    <NoteBlock label="Cancelled by the student">
                      {m.cancelReason || <span style={muted}>No reason given</span>}
                      {m.cancelledAt && <div><small style={muted}>Cancelled on {formatDay(m.cancelledAt)}, {formatTime(m.cancelledAt)}</small></div>}
                    </NoteBlock>
                  )}
                  {m.privateNotes && <NoteBlock label="Advisor's private notes">{m.privateNotes}</NoteBlock>}
                  {m.studentSummary && <NoteBlock label="Summary sent to the student">{m.studentSummary}</NoteBlock>}
                  {m.state === 'needs_outcome' && <small style={muted}>The advisor has not recorded this meeting yet.</small>}
                  {!m.cancelReason && !m.privateNotes && !m.studentSummary && m.state !== 'needs_outcome' && m.state !== 'cancelled_by_student' && <span style={muted}>—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// Small arrow next to the advisor's name: points right when closed, down when open
function Chevron({ open }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"
      style={{ flexShrink: 0, transition: 'transform 0.15s', transform: open ? 'rotate(90deg)' : 'none' }}>
      <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function AdvisingOverview() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [openAdvisor, setOpenAdvisor] = useState(null); // email of the advisor whose meetings are shown
  const [details, setDetails] = useState({}); // email -> { loading, error, meetings }
  const [detailFilter, setDetailFilter] = useState('all');

  async function loadMeetings(email) {
    setDetails((d) => ({ ...d, [email]: { loading: true } }));
    try {
      const res = await api.get(`/advisors/office-hours/overview/meetings?advisor=${encodeURIComponent(email)}`);
      setDetails((d) => ({ ...d, [email]: { meetings: res.meetings } }));
    } catch (err) {
      setDetails((d) => ({ ...d, [email]: { error: err.message } }));
    }
  }

  // Open one advisor at a time; clicking the open one closes it
  function toggleAdvisor(email) {
    if (openAdvisor === email) {
      setOpenAdvisor(null);
      return;
    }
    setOpenAdvisor(email);
    setDetailFilter('all');
    if (!details[email] || details[email].error) loadMeetings(email);
  }

  async function load() {
    setLoading(true);
    setDetails({}); // Refresh also reloads any open meeting list
    if (openAdvisor) loadMeetings(openAdvisor);
    try {
      setData(await api.get('/advisors/office-hours/overview'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const back = null; // the top bar has a Back button on every page

  if (error) {
    return (
      <div>
        {back}
        <h2>Advising overview</h2>
        <p role="alert" className="alert alert-error">{error}</p>
        <button type="button" onClick={load}>Try again</button>
      </div>
    );
  }
  if (!data) {
    return (
      <div>
        {back}
        <h2>Advising overview</h2>
        <p>Loading the overview...</p>
      </div>
    );
  }

  const { period, totals, advisors, studentsNotMet } = data;
  const metPercent = percent(totals.studentsMet, totals.advisingStudents);
  const activeFilter = FILTERS.find((f) => f.value === filter);
  const followUp = studentsNotMet.filter(activeFilter.test);
  const countFor = (f) => studentsNotMet.filter(f.test).length;

  return (
    <div>
      {back}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h2>Advising overview</h2>
          <p className="page-lead">
            {period.label} · {formatDate(period.from)} – {formatDate(period.to)}
          </p>
        </div>
        <button type="button" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {/* ---- Term at a glance ---- */}
      <section aria-label="This term at a glance" className="stat-row">
        <Tile label="Advising students" value={totals.advisingStudents} />
        <Tile
          label="Met an advisor"
          value={`${totals.studentsMet}`}
          hint={`${metPercent}% of students`}
          tone={metPercent >= 50 ? 'ok' : undefined}
        />
        <Tile label="Not met yet" value={totals.studentsNotMet} hint="Need a follow-up" tone={totals.studentsNotMet > 0 ? 'warn' : 'ok'} />
        <Tile label="Meetings held" value={totals.meetingsHeld} />
        <Tile label="No-shows" value={totals.noShows} tone={totals.noShows > 0 ? 'warn' : undefined} />
        <Tile label="Upcoming meetings" value={totals.upcoming} />
      </section>

      {/* ---- Advisors ---- */}
      <section className="panel" style={{ marginBottom: 14 }} aria-labelledby="ov-advisors">
        <h3 id="ov-advisors">
          Advisors <span className="count">{advisors.length}</span>
        </h3>
        <p style={{ ...muted, margin: 0, padding: '8px 14px 0', fontSize: 13 }}>
          Select an advisor to see each meeting: who attended, who did not show up, and the notes.
        </p>
        {advisors.length === 0 ? (
          <p className="empty-note">There are no advisors in the advising system.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', border: 0, borderRadius: 0 }}>
              <thead>
                <tr>
                  <th style={cell}>Advisor</th>
                  <th style={cell}>Students met</th>
                  <th style={num}>Slots offered</th>
                  <th style={num}>Held</th>
                  <th style={num}>No-shows</th>
                  <th style={num}>Attendance</th>
                  <th style={num}>Upcoming</th>
                  <th style={num}>Needs outcome</th>
                  <th style={num}>Cancelled</th>
                </tr>
              </thead>
              <tbody>
                {advisors.map((row) => {
                  const isOpen = openAdvisor === row.advisor.email;
                  const panelId = `ov-meetings-${row.advisor.email.replace(/[^a-z0-9]/gi, '-')}`;
                  return (
                  <Fragment key={row.advisor.email}>
                  <tr style={isOpen ? { background: 'var(--surface-2)' } : undefined}>
                    <td style={cell}>
                      <button
                        type="button"
                        onClick={() => toggleAdvisor(row.advisor.email)}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        title={isOpen ? 'Hide meetings' : 'Show meetings'}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0, minHeight: 0, border: 0, background: 'transparent', fontWeight: 700, color: 'var(--ink)', cursor: 'pointer' }}
                      >
                        <Chevron open={isOpen} />
                        {row.advisor.fullName}
                      </button>
                      {!row.advisor.isInAdvisingSystem && <span className="pill pill-muted" style={{ marginLeft: 6 }}>Removed</span>}
                      {!row.advisor.isActive && <span className="pill pill-bad" style={{ marginLeft: 6 }}>Inactive</span>}
                      <div><small style={muted}>{row.advisor.email}</small></div>
                    </td>
                    <td style={cell}>
                      {row.assignedStudents > 0 ? <Progress part={row.studentsMet} whole={row.assignedStudents} /> : <span style={muted}>No students</span>}
                    </td>
                    <td style={num}>{row.slotsOffered}</td>
                    <td style={num}>{row.attended}</td>
                    <td style={num}>{row.noShows}</td>
                    <td style={num}>
                      {row.attendanceRate === null ? (
                        <span style={muted} title="No finished meetings yet">—</span>
                      ) : (
                        <span style={{ fontWeight: 700, color: row.attendanceRate < LOW_ATTENDANCE ? 'var(--red-dark)' : '#067647' }}>
                          {row.attendanceRate}%
                        </span>
                      )}
                    </td>
                    <td style={num}>{row.upcoming}</td>
                    <td style={num}>
                      {row.awaitingOutcome > 0 ? (
                        <span className="pill" style={{ background: 'var(--gold-soft)', color: 'var(--gold-ink)' }} title="Meetings that happened but have no record yet">
                          {row.awaitingOutcome}
                        </span>
                      ) : (
                        0
                      )}
                    </td>
                    <td style={num} title="Cancelled by the advisor · by students">
                      {row.cancelledByAdvisor} · {row.cancelledByStudents}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr id={panelId}>
                      <td colSpan={9} style={{ padding: 0, background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
                        <MeetingDetails
                          advisorName={row.advisor.fullName}
                          state={details[row.advisor.email] || { loading: true }}
                          filter={detailFilter}
                          onFilter={setDetailFilter}
                          onRetry={() => loadMeetings(row.advisor.email)}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ ...muted, fontSize: 12, borderTop: '1px solid var(--border)' }}>
          Attendance = held ÷ (held + no-shows). Cancelled = by the advisor · by students. Needs outcome = meetings that already started but were not recorded.
        </p>
      </section>

      {/* ---- Follow-up list ---- */}
      <section className="panel" aria-labelledby="ov-follow">
        <h3 id="ov-follow" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>
            Students not met yet <span className="count">{studentsNotMet.length}</span>
          </span>
          <Segmented
            label="Filter students"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map((f) => ({ value: f.value, label: `${f.label} (${countFor(f)})` }))}
          />
        </h3>

        {studentsNotMet.length === 0 ? (
          <p className="empty-note">Every advising student has met an advisor this term.</p>
        ) : followUp.length === 0 ? (
          <p className="empty-note">No students in this group.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', border: 0, borderRadius: 0 }}>
              <thead>
                <tr>
                  <th style={cell}>Student</th>
                  <th style={cell}>Student ID</th>
                  <th style={cell}>Advisor</th>
                  <th style={cell}>Next step</th>
                  <th style={cell}><span style={srOnly}>Open</span></th>
                </tr>
              </thead>
              <tbody>
                {followUp.map((s) => (
                  <tr key={s.studentId}>
                    <td style={cell}>
                      <Link to={`/students/${encodeURIComponent(s.studentId)}`}>{s.fullName}</Link>
                    </td>
                    <td style={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>{s.studentId}</td>
                    <td style={cell}>
                      {s.advisor || <span className="pill" style={{ background: '#fff4e5', color: '#b54708' }}>Not assigned</span>}
                    </td>
                    <td style={cell}>
                      {!s.advisor ? (
                        <span>Assign an advisor first</span>
                      ) : s.hasUpcomingMeeting ? (
                        <span className="pill pill-ok">Meeting booked</span>
                      ) : (
                        <span style={muted}>No meeting booked yet</span>
                      )}
                    </td>
                    <td style={{ ...cell, textAlign: 'right' }}>
                      {!s.advisor ? (
                        <Link className="btn btn-sm" to="/advisors" style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}>
                          Assign advisor
                        </Link>
                      ) : (
                        <Link className="btn btn-sm" to={`/students/${encodeURIComponent(s.studentId)}`} style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}>
                          Open student
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
