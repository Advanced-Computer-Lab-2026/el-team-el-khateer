 import { useEffect, useState } from 'react';
  import Section from '../components/Section';
  import { api } from '../api/client';
  import CourseForm, { COURSE_TYPES, MAJORS, SEASONS } from '../components/CourseForm';
  import CourseImport from '../components/CourseImport';
  import { confirmDialog } from '../components/confirmDialog';

  // Owner: M6 (18-21) + M7 (128) - requirements 18, 19, 20, 21, 128.
  // M6: view the catalogue and each course's details (19), create (18), update (20), delete (21).
  // M7: the CSV import (128) goes next to the "Create course" button in the list view.

  const EMPTY_FILTERS = { search: '', type: '', major: '', semester: '', season: '' };
  const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const TYPE_LABELS = Object.fromEntries(COURSE_TYPES.map((t) => [t.value, t.label]));

  const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign:
  'top' };

  const majorsText = (c) => c.majors.map((m) => `${m.major} (semester ${m.recommendedSemester})`).join(', ');
  const prereqText = (c) => (c.prerequisites.length ? c.prerequisites.map((p) => p.code).join(', ') : 'None');

  function Filter({ label, name, value, onChange, options }) {
    return (
      <label className="filter">
        <span>{label}</span>
        <select name={name} value={value} onChange={onChange}>
          <option value="">All</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
    );
  }
  const simple = (arr) => arr.map((v) => ({ value: String(v), label: String(v) }));

  export default function Courses() {
    const [courses, setCourses] = useState([]);
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const [showImport, setShowImport] = useState(false);

    // view.mode: 'list' | 'details' | 'form'   (form with course = update, without = create)
    const [view, setView] = useState({ mode: 'list' });
    const [allCourses, setAllCourses] = useState([]); // unfiltered, for the prerequisite picker

    useEffect(() => {
      let cancelled = false;

      const timer = setTimeout(async () => {
        try {
          setLoading(true);
          const params = new URLSearchParams();
          Object.entries(filters).forEach(([k, v]) => {
            if (v && v.trim()) params.set(k, v.trim());
          });
          const qs = params.toString();
          const data = await api.get(`/courses${qs ? `?${qs}` : ''}`);
          if (cancelled) return;
          setCourses(data);
          setError('');
        } catch (err) {
          if (!cancelled) setError(err.message);
        } finally {
          if (!cancelled) setLoading(false);
        }
      }, 300); // small delay so typing in search doesn't fire a request per keystroke

      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [filters, reloadKey]);

    const handleFilter = (e) => setFilters({ ...filters, [e.target.name]: e.target.value });
    const backToList = () => setView({ mode: 'list' });

    async function openForm(course) {
      setNotice('');
      setError('');
      try {
        setAllCourses(await api.get('/courses'));
        setView({ mode: 'form', course });
      } catch (err) {
        setError(err.message);
      }
    }

    function handleSaved(saved, action) {
      setNotice(`${saved.code} ${action}.`);
      setReloadKey((k) => k + 1);
      setView({ mode: 'details', course: saved });
    }

    async function remove(course) {
      if (!(await confirmDialog(`Delete ${course.code} – ${course.name} from the catalogue? This cannot be undone.`, { title: 'Delete course', confirmLabel: 'Delete' })))
  return;
      setNotice('');
      try {
        await api.delete(`/courses/${course._id}`);
        setError('');
        setNotice(`${course.code} deleted.`);
        setReloadKey((k) => k + 1);
        backToList();
      } catch (err) {
        setError(err.message);
      }
    }

    const messages = (
      <>
        {notice && <p role="status" style={{ color: '#067647' }}>{notice}</p>}
        {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      </>
    );

    if (view.mode === 'form') {
      return (
        <div>
          <h1>{view.course ? `Update ${view.course.code}` : 'Create course'}</h1>
          <CourseForm
            course={view.course || null}
            allCourses={allCourses}
            onSaved={handleSaved}
            onCancel={() => (view.course ? setView({ mode: 'details', course: view.course }) : backToList())}
          />
        </div>
      );
    }

    if (view.mode === 'details') {
      const c = view.course;
      const rows = [
        ['Course code', c.code],
        ['Course name', c.name],
        ['Credit hours', c.creditHours],
        ['Weekly hours', `${c.lectureHours} lecture, ${c.tutorialHours} tutorial, ${c.labHours} lab`],
        ['Course type', TYPE_LABELS[c.type] || c.type],
        ['Faculty', c.faculty],
        ['Majors and recommended semester', majorsText(c)],
        ['Offering season', c.offeringSeasons.join(', ')],
        [
          'Prerequisites',
          c.prerequisites.length ? c.prerequisites.map((p) => `${p.code} – ${p.name}`).join(', ') : 'None',
        ],
      ];
      return (
        <div>
          <button onClick={backToList}>← Back to catalogue</button>
          <h1>{c.code} – {c.name}</h1>
          {messages}
          <table style={{ borderCollapse: 'collapse', background: 'var(--card)' }}>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th style={cell}>{label}</th>
                  <td style={cell}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={() => openForm(c)}>Edit</button>
            <button onClick={() => remove(c)}>Delete</button>
          </div>
        </div>
      );
    }

    return (
      <div className="sections">
        <Section
          title="Course catalogue"
          count={loading ? null : courses.length}
          actions={
            <div className="section-actions">
              <button type="button" className="btn-sm" aria-expanded={showImport} onClick={() => setShowImport((v) => !v)}>
                {showImport ? 'Hide CSV import' : 'Import from CSV'}
              </button>
              <button type="button" className="btn-primary" onClick={() => openForm(null)}>Create course</button>
            </div>
          }
        >
          {showImport && <CourseImport onComplete={() => setReloadKey((k) => k + 1)} />}

          <div className="filter-bar">
            <input
              name="search" type="search" placeholder="Search by course code or name" aria-label="Search courses"
              value={filters.search} onChange={handleFilter} className="filter-search"
            />
            <Filter label="Type" name="type" value={filters.type} onChange={handleFilter} options={COURSE_TYPES} />
            <Filter label="Major" name="major" value={filters.major} onChange={handleFilter} options={simple(MAJORS)} />
            <Filter label="Semester" name="semester" value={filters.semester} onChange={handleFilter} options={simple(SEMESTERS)} />
            <Filter label="Season" name="season" value={filters.season} onChange={handleFilter} options={simple(SEASONS)} />
            <button type="button" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
          </div>

          {messages}
          {loading && <p>Loading courses...</p>}
          {!loading && !error && courses.length === 0 && <p className="empty-note">No courses found.</p>}

          {!loading && courses.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', background: 'var(--card)' }}>
                <thead>
                  <tr>
                    {['Code', 'Name', 'Credit hours', 'Type', 'Majors', 'Season', 'Prerequisites', ''].map((h, i) => (
                      <th key={i} style={cell}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {courses.map((c) => (
                    <tr key={c._id}>
                      <td style={{ ...cell, whiteSpace: 'nowrap' }}><strong>{c.code}</strong></td>
                      <td style={cell}>{c.name}</td>
                      <td style={cell}>{c.creditHours}</td>
                      <td style={cell}>{TYPE_LABELS[c.type] || c.type}</td>
                      <td style={cell}>{majorsText(c)}</td>
                      <td style={cell}>{c.offeringSeasons.join(', ')}</td>
                      <td style={cell}>{prereqText(c)}</td>
                      <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn-sm" onClick={() => { setNotice(''); setView({ mode: 'details', course: c }); }}>View</button>{' '}
                        <button type="button" className="btn-sm" onClick={() => openForm(c)}>Edit</button>{' '}
                        <button type="button" className="btn-sm btn-danger" onClick={() => remove(c)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    );
  }
