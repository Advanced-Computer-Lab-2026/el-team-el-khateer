import { useCallback, useEffect, useState } from 'react';

// Owner: M8 | Requirements 28, 29, 30 - schedule templates and group assignment (Coordinator)
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const MAJORS = ['CS', 'DMET'];
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function getToken() {
  // CHECK: use the same key your login code saves the token under
  return localStorage.getItem('token');
}

async function api(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Request failed');
  return data;
}

// CHECK: adjust to the fields in M6's Term model (see GET /api/terms)
function termName(t) {
  return t ? `${t.season} ${t.academicYear}` : '';
}

function slotLabel(s) {
  return `${s.type} group ${s.groupNumber} - ${s.day} ${s.startTime}-${s.endTime}, ${s.room}`;
}

const box = { border: '1px solid #ddd', borderRadius: 12, padding: 16, marginTop: 16 };
const th = { padding: 8, textAlign: 'left', borderBottom: '2px solid #ddd' };
const td = { padding: 8, borderBottom: '1px solid #eee' };

/* ------------------------------ Templates tab ------------------------------ */

function TemplatesTab({ term, major, semester }) {
  const [templates, setTemplates] = useState([]);
  const [editing, setEditing] = useState(null); // { id, studyGroup, selected: { offeringId: [slotId] } }
  const [offerings, setOfferings] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadTemplates = useCallback(async () => {
    if (!term) return;
    try {
      const data = await api(`/api/templates?term=${term}&major=${major}&semester=${semester}`);
      setTemplates(data.templates);
    } catch (err) {
      setError(err.message);
    }
  }, [term, major, semester]);

  useEffect(() => {
    setEditing(null);
    setMessage('');
    setError('');
    loadTemplates();
  }, [loadTemplates]);

  async function loadOfferings() {
    const data = await api(
      `/api/templates/available-offerings?term=${term}&major=${major}&semester=${semester}`
    );
    setOfferings(data.offerings);
  }

  async function startCreate() {
    setMessage('');
    setError('');
    try {
      await loadOfferings();
      setEditing({ id: null, studyGroup: '', selected: {} });
    } catch (err) {
      setError(err.message);
    }
  }

  async function startEdit(id) {
    setMessage('');
    setError('');
    try {
      const data = await api(`/api/templates/${id}`);
      const t = data.template;
      const selected = {};
      t.entries.forEach((e) => {
        if (e.offering) selected[e.offering._id] = e.slots.map((s) => s._id);
      });
      await loadOfferings();
      setEditing({ id: t._id, studyGroup: t.studyGroup, selected });
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleSlot(offeringId, slotId) {
    setEditing((e) => {
      const current = e.selected[offeringId] || [];
      const next = current.includes(slotId)
        ? current.filter((x) => x !== slotId)
        : [...current, slotId];
      return { ...e, selected: { ...e.selected, [offeringId]: next } };
    });
  }

  async function save() {
    setMessage('');
    setError('');
    const entries = Object.entries(editing.selected)
      .filter(([, slotIds]) => slotIds.length > 0)
      .map(([offering, slotIds]) => ({ offering, slotIds }));
    try {
      if (editing.id) {
        await api(`/api/templates/${editing.id}`, { method: 'PUT', body: JSON.stringify({ entries }) });
        setMessage('Template updated.');
      } else {
        await api('/api/templates', {
          method: 'POST',
          body: JSON.stringify({ term, major, semester, studyGroup: editing.studyGroup, entries }),
        });
        setMessage('Template created as a draft.');
      }
      setEditing(null);
      loadTemplates();
    } catch (err) {
      setError(err.message);
    }
  }

  async function setStatus(t, status) {
    setMessage('');
    setError('');
    try {
      await api(`/api/templates/${t._id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      setMessage(status === 'published' ? 'Template published.' : 'Template set back to draft.');
      loadTemplates();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      {message && <p style={{ color: 'green' }}>{message}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      {!editing && (
        <>
          <button type="button" onClick={startCreate} disabled={!term}>
            + New template for {major} semester {semester}
          </button>

          <div style={box}>
            <h3 style={{ marginTop: 0 }}>
              Templates for {major} semester {semester}
            </h3>
            {templates.length === 0 ? (
              <p>No templates yet.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Study group</th>
                    <th style={th}>Courses</th>
                    <th style={th}>Status</th>
                    <th style={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map((t) => (
                    <tr key={t._id}>
                      <td style={td}>{t.studyGroup}</td>
                      <td style={td}>{t.entriesCount}</td>
                      <td style={td}>{t.status}</td>
                      <td style={td}>
                        <button type="button" onClick={() => startEdit(t._id)}>Edit</button>{' '}
                        {t.status === 'draft' ? (
                          <button type="button" onClick={() => setStatus(t, 'published')}>Publish</button>
                        ) : (
                          <button type="button" onClick={() => setStatus(t, 'draft')}>Unpublish</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {editing && (
        <div style={box}>
          <h3 style={{ marginTop: 0 }}>
            {editing.id ? 'Edit template' : 'New template'} - {major} semester {semester}
          </h3>

          <div style={{ marginBottom: 12 }}>
            <label>
              Study group{' '}
              <input
                value={editing.studyGroup}
                disabled={!!editing.id}
                placeholder="e.g. 1-A"
                onChange={(e) => setEditing({ ...editing, studyGroup: e.target.value })}
              />
            </label>
          </div>

          {offerings.length === 0 ? (
            <p>No published offerings are available for {major} semester {semester} in this term.</p>
          ) : (
            offerings.map((o) => (
              <div key={o._id} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 600 }}>
                  {o.course.code} - {o.course.name}
                </div>
                {o.slots.map((s) => (
                  <label key={s._id} style={{ display: 'block', marginLeft: 12 }}>
                    <input
                      type="checkbox"
                      checked={(editing.selected[o._id] || []).includes(s._id)}
                      onChange={() => toggleSlot(o._id, s._id)}
                    />{' '}
                    {slotLabel(s)} ({s.remainingCapacity} seats left)
                  </label>
                ))}
              </div>
            ))
          )}

          <button type="button" onClick={save}>Save template</button>{' '}
          <button type="button" onClick={() => setEditing(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Assign tab -------------------------------- */

function AssignTab({ term, major, semester }) {
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [students, setStudents] = useState([]);
  const [picked, setPicked] = useState([]);
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');

  const loadStudents = useCallback(async () => {
    if (!term) return;
    try {
      const data = await api(
        `/api/templates/assignable-students?term=${term}&major=${major}&semester=${semester}`
      );
      setStudents(data.students);
    } catch (err) {
      setError(err.message);
    }
  }, [term, major, semester]);

  useEffect(() => {
    setGroupId('');
    setPicked([]);
    setResults([]);
    setError('');
    if (!term) return;
    api(`/api/templates?term=${term}&major=${major}&semester=${semester}`)
      .then((data) => setGroups(data.templates.filter((t) => t.status === 'published')))
      .catch((err) => setError(err.message));
    loadStudents();
  }, [term, major, semester, loadStudents]);

  const toggle = (id) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function assign() {
    setError('');
    setResults([]);
    try {
      const data = await api(`/api/templates/${groupId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ studentIds: picked }),
      });
      setResults(data.results);
      setPicked([]);
      loadStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      <div style={{ marginBottom: 12 }}>
        <label>
          Assign to group{' '}
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Choose a published group</option>
            {groups.map((g) => (
              <option key={g._id} value={g._id}>
                {g.studyGroup}
              </option>
            ))}
          </select>
        </label>
        {groups.length === 0 && (
          <span style={{ marginLeft: 8, color: '#777' }}>
            No published templates for {major} semester {semester}.
          </span>
        )}
      </div>

      <div style={box}>
        <h3 style={{ marginTop: 0 }}>
          Normal students - {major} semester {semester}
        </h3>
        {students.length === 0 ? (
          <p>No active normal students found.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}></th>
                <th style={th}>Name</th>
                <th style={th}>Student ID</th>
                <th style={th}>Current group</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s._id}>
                  <td style={td}>
                    <input type="checkbox" checked={picked.includes(s._id)} onChange={() => toggle(s._id)} />
                  </td>
                  <td style={td}>{s.fullName}</td>
                  <td style={td}>{s.studentId}</td>
                  <td style={td}>{s.currentGroup ? s.currentGroup.studyGroup : 'Not assigned'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div style={{ marginTop: 12 }}>
          <button type="button" onClick={() => setPicked(students.map((s) => s._id))}>Select all</button>{' '}
          <button type="button" onClick={() => setPicked([])}>Clear</button>{' '}
          <button type="button" onClick={assign} disabled={!groupId || picked.length === 0}>
          Assign {picked.length} student(s)
          </button>
          {!groupId && (
            <span style={{ marginLeft: 8, color: '#b45309' }}>
              Choose a published group above first.
            </span>
          )}
          {groupId && picked.length === 0 && (
            <span style={{ marginLeft: 8, color: '#b45309' }}>Tick at least one student.</span>
          )}
        </div>
      </div>

      {results.length > 0 && (
        <div style={box}>
          <h3 style={{ marginTop: 0 }}>Result</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {results.map((r) => (
                <tr key={r.studentId}>
                  <td style={td}>{r.fullName || r.studentId}</td>
                  <td style={{ ...td, color: r.status === 'failed' ? 'crimson' : 'green' }}>
                    {r.status}
                    {r.message ? `: ${r.message}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Page ------------------------------------ */

export default function Templates() {
  const [terms, setTerms] = useState([]);
  const [term, setTerm] = useState('');
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState(1);
  const [tab, setTab] = useState('templates');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/terms')
      .then((data) => {
        const list = Array.isArray(data) ? data : data.terms || [];
        setTerms(list);
        // Default to the term that is running now (the list is newest-first, so list[0] is often next term)
        const now = new Date();
        const current = list.find((t) => new Date(t.termStart) <= now && now <= new Date(t.termEnd));
        if (list.length) setTerm((current || list[0])._id);
      })
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: 24 }}>
      <h1>Standard schedule templates</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
        <label>
          Term{' '}
          <select value={term} onChange={(e) => setTerm(e.target.value)}>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>
                {termName(t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Major{' '}
          <select value={major} onChange={(e) => setMajor(e.target.value)}>
            {MAJORS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Semester{' '}
          <select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>
            {SEMESTERS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ marginBottom: 16 }}>
        <button type="button" onClick={() => setTab('templates')} disabled={tab === 'templates'}>
          Templates
        </button>{' '}
        <button type="button" onClick={() => setTab('assign')} disabled={tab === 'assign'}>
          Assign students
        </button>
      </div>

      {tab === 'templates' ? (
        <TemplatesTab term={term} major={major} semester={semester} />
      ) : (
        <AssignTab term={term} major={major} semester={semester} />
      )}
    </div>
  );
}