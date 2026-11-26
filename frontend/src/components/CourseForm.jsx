import { useState } from 'react';
import { api } from '../api/client';

// Owner: M6 - create (req 18) and update (req 20) form for a catalogue course.

export const COURSE_TYPES = [
  { value: 'core', label: 'Core' },
  { value: 'elective', label: 'Elective' },
  { value: 'huma', label: 'Huma' },
];
export const MAJORS = ['CS', 'DMET'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];

const fieldStyle = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14 };
const groupStyle = { border: '1px solid var(--border-strong)', borderRadius: 6, padding: 12, margin: 0 };

function toForm(course) {
  const semesters = { CS: '', DMET: '' };
  (course?.majors || []).forEach((m) => { semesters[m.major] = String(m.recommendedSemester); });
  return {
    code: course?.code || '',
    name: course?.name || '',
    creditHours: course ? String(course.creditHours) : '',
    lectureHours: String(course?.lectureHours ?? 0),
    tutorialHours: String(course?.tutorialHours ?? 0),
    labHours: String(course?.labHours ?? 0),
    type: course?.type || 'core',
    faculty: course?.faculty || 'MET',
    majors: (course?.majors || []).map((m) => m.major),
    semesters,
    offeringSeasons: course?.offeringSeasons || [],
    prerequisites: (course?.prerequisites || []).map((p) => p._id),
  };
}

const toggle = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

// course: the course being edited, or null to create. allCourses: used for the prerequisite list.
export default function CourseForm({ course, allCourses, onSaved, onCancel }) {
  const [form, setForm] = useState(() => toForm(course));
  const [prereqSearch, setPrereqSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handle = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const candidates = allCourses.filter((c) => c._id !== course?._id);
  const needle = prereqSearch.trim().toLowerCase();
  const visible = candidates.filter(
    (c) => !needle || c.code.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle)
  );
  const selected = candidates.filter((c) => form.prerequisites.includes(c._id));

  async function submit(e) {
    e.preventDefault();
    if (form.majors.length === 0) return setError('Select at least one major');
    if (form.offeringSeasons.length === 0) return setError('Select at least one offering season');

    const payload = {
      code: form.code,
      name: form.name,
      creditHours: Number(form.creditHours),
      lectureHours: Number(form.lectureHours),
      tutorialHours: Number(form.tutorialHours),
      labHours: Number(form.labHours),
      type: form.type,
      faculty: form.faculty,
      majors: form.majors.map((major) => ({ major, recommendedSemester: Number(form.semesters[major]) })),
      offeringSeasons: form.offeringSeasons,
      prerequisites: form.prerequisites,
    };

    setSaving(true);
    setError('');
    try {
      const saved = course
        ? await api.put(`/courses/${course._id}`, payload)
        : await api.post('/courses', payload);
      onSaved(saved, course ? 'updated' : 'created');
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 720, background: '#fff', padding: 20, borderRadius: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 16 }}>
        <label style={fieldStyle}>
          <span>Course code</span>
          <input name="code" value={form.code} onChange={handle} placeholder="CSEN 301" required />
        </label>
        <label style={fieldStyle}>
          <span>Course name</span>
          <input name="name" value={form.name} onChange={handle} required />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginTop: 16 }}>
        <label style={fieldStyle}>
          <span>Credit hours</span>
          <input type="number" name="creditHours" min="1" value={form.creditHours} onChange={handle} required />
        </label>
        <label style={fieldStyle}>
          <span>Lecture hours</span>
          <input type="number" name="lectureHours" min="0" value={form.lectureHours} onChange={handle} required />
        </label>
        <label style={fieldStyle}>
          <span>Tutorial hours</span>
          <input type="number" name="tutorialHours" min="0" value={form.tutorialHours} onChange={handle} required />
        </label>
        <label style={fieldStyle}>
          <span>Lab hours</span>
          <input type="number" name="labHours" min="0" value={form.labHours} onChange={handle} required />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 16 }}>
        <label style={fieldStyle}>
          <span>Course type</span>
          <select name="type" value={form.type} onChange={handle}>
            {COURSE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label style={fieldStyle}>
          <span>Faculty</span>
          <input name="faculty" value={form.faculty} onChange={handle} required />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 16 }}>
        <fieldset style={groupStyle}>
          <legend>Majors and recommended semester</legend>
          {MAJORS.map((major) => {
            const checked = form.majors.includes(major);
            return (
              <div key={major} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <label style={{ width: 70 }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setForm({ ...form, majors: toggle(form.majors, major) })}
                  />{' '}
                  {major}
                </label>
                <input
                  type="number" min="1" max="10" placeholder="Semester" aria-label={`${major} recommended semester`}
                  value={form.semesters[major]} disabled={!checked} required={checked}
                  onChange={(e) => setForm({ ...form, semesters: { ...form.semesters, [major]: e.target.value } })}
                  style={{ width: 100 }}
                />
              </div>
            );
          })}
        </fieldset>

        <fieldset style={groupStyle}>
          <legend>Offering season</legend>
          {SEASONS.map((season) => (
            <label key={season} style={{ display: 'block', marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={form.offeringSeasons.includes(season)}
                onChange={() => setForm({ ...form, offeringSeasons: toggle(form.offeringSeasons, season) })}
              />{' '}
              {season}
            </label>
          ))}
        </fieldset>
      </div>

      <fieldset style={{ ...groupStyle, marginTop: 16 }}>
        <legend>Prerequisites</legend>
        <p style={{ margin: '0 0 8px', fontSize: 14 }}>
          Selected: {selected.length ? selected.map((c) => c.code).join(', ') : 'none'}
        </p>
        <input
          type="search" placeholder="Search courses by code or name" value={prereqSearch}
          onChange={(e) => setPrereqSearch(e.target.value)} style={{ width: '100%', marginBottom: 8 }}
        />
        <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--chip)', padding: 8 }}>
          {visible.length === 0 && <span style={{ fontSize: 14 }}>No matching courses.</span>}
          {visible.map((c) => (
            <label key={c._id} style={{ display: 'block', fontSize: 14, marginBottom: 4 }}>
              <input
                type="checkbox"
                checked={form.prerequisites.includes(c._id)}
                onChange={() => setForm({ ...form, prerequisites: toggle(form.prerequisites, c._id) })}
              />{' '}
              {c.code} – {c.name}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

      <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : course ? 'Save changes' : 'Create course'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}
