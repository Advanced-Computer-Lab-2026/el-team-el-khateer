import { useState } from 'react';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn']; // confirm with M9
const EMPTY = { status: '', course: '', advisor: '', from: '', to: '' };

// Owner: M5 | Req 45 - filter by status, advisor, course and submission date.
export default function ReviewFilters({ applied, options, onApply }) {
  const [draft, setDraft] = useState({ ...EMPTY, ...applied });
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  function handleSubmit(e) {
    e.preventDefault();
    onApply((current) => ({ search: current.search || '', ...draft }));
  }

  function handleReset() {
    setDraft(EMPTY);
    onApply((current) => ({ search: current.search || '' }));
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <select value={draft.status} onChange={set('status')} aria-label="Status">
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <select value={draft.course} onChange={set('course')} aria-label="Course">
        <option value="">All courses</option>
        {(options?.courses || []).map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
      </select>
      <select value={draft.advisor} onChange={set('advisor')} aria-label="Advisor">
        <option value="">All advisors</option>
        {(options?.advisors || []).map((a) => <option key={a.id} value={a.id}>{a.fullName}</option>)}
      </select>
      <label>From <input type="date" value={draft.from} onChange={set('from')} /></label>
      <label>To <input type="date" value={draft.to} onChange={set('to')} /></label>
      <button type="submit">Apply filters</button>
      <button type="button" onClick={handleReset}>Reset</button>
    </form>
  );
}