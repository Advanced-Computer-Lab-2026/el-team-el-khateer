import { useEffect, useState } from "react";
import { api } from "../api/client";

// Owner: M7 - requirements 22 (create an offering with its slots) and 23 (view offerings / one offering).

const MAJORS = ["CS", "DMET"];
const SLOT_TYPES = ["lecture", "tutorial", "lab"];
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

const EMPTY_GROUP = { major: "CS", semester: 1 };
const EMPTY_SLOT = { type: "lecture", groupNumber: 1, day: "Saturday", startTime: "08:30", endTime: "10:00", room: "", maxCapacity: "" };

const fieldStyle = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14 };
const cell = { textAlign: "left", padding: "8px 12px", borderBottom: "1px solid #e4e7eb" };
const box = { background: "#fff", padding: 20, borderRadius: 6 };

const termName = (t) => `${t.season} ${t.academicYear}`;
const groupsText = (groups) => groups.map((g) => `${g.major} sem ${g.semester}`).join(", ");
const typeName = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function StatusBadge({ status }) {
  const published = status === "published";
  return (
    <span style={{
      padding: "2px 8px", borderRadius: 10, fontSize: 12,
      background: published ? "#d1fadf" : "#e4e7eb", color: published ? "#067647" : "#3e4c59",
    }}>
      {published ? "Published" : "Draft"}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <label style={fieldStyle}>
      <span>{label}</span>
      {children}
    </label>
  );
}

// ---------- Req 23: one offering with all of its slots ----------
function OfferingDetail({ offering, onBack }) {
  return (
    <div>
      <button onClick={onBack}>&larr; Back to offerings</button>
      <h1>{offering.course ? `${offering.course.code} - ${offering.course.name}` : "Deleted course"}</h1>

      <div style={{ ...box, marginBottom: 16 }}>
        <p><strong>Term:</strong> {offering.term ? termName(offering.term) : "-"}</p>
        <p><strong>Status:</strong> <StatusBadge status={offering.status} /></p>
        <p><strong>Instructors:</strong> {offering.instructors.length ? offering.instructors.join(", ") : "None assigned"}</p>
        <p><strong>Eligible groups:</strong> {groupsText(offering.eligibleGroups)}</p>
      </div>

      <h2>Lecture, tutorial and lab slots</h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", background: "#fff" }}>
          <thead>
            <tr>
              {["Type", "Group", "Day", "Time", "Room", "Max capacity", "Assigned", "Remaining"].map((h) => (
                <th key={h} style={cell}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {offering.slots.map((s) => (
              <tr key={s._id}>
                <td style={cell}>{typeName(s.type)}</td>
                <td style={cell}>{s.groupNumber}</td>
                <td style={cell}>{s.day}</td>
                <td style={cell}>{s.startTime} - {s.endTime}</td>
                <td style={cell}>{s.room}</td>
                <td style={cell}>{s.maxCapacity}</td>
                <td style={cell}>{s.assignedCount}</td>
                <td style={cell}>{s.remainingCapacity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- Req 22: create an offering and its slots ----------
function OfferingForm({ terms, defaultTermId, onCancel, onCreated }) {
  const [courses, setCourses] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({
    course: "", term: defaultTermId, instructors: "",
    eligibleGroups: [{ ...EMPTY_GROUP }], slots: [{ ...EMPTY_SLOT }],
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/courses").then(setCourses).catch((err) => setLoadError(err.message));
  }, []);

  const setField = (name, value) => setForm({ ...form, [name]: value });
  const setRow = (list, index, name, value) =>
    setForm({ ...form, [list]: form[list].map((row, i) => (i === index ? { ...row, [name]: value } : row)) });
  const addRow = (list, empty) => setForm({ ...form, [list]: [...form[list], { ...empty }] });
  const removeRow = (list, index) => setForm({ ...form, [list]: form[list].filter((_, i) => i !== index) });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        course: form.course,
        term: form.term,
        instructors: form.instructors.split(",").map((n) => n.trim()).filter(Boolean),
        eligibleGroups: form.eligibleGroups.map((g) => ({ major: g.major, semester: Number(g.semester) })),
        slots: form.slots.map((s) => ({
          type: s.type, groupNumber: Number(s.groupNumber), day: s.day,
          startTime: s.startTime, endTime: s.endTime, room: s.room.trim(), maxCapacity: Number(s.maxCapacity),
        })),
      };
      const created = await api.post("/offerings", payload);
      onCreated(created);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1>Create course offering</h1>
      <form onSubmit={submit} style={{ ...box, maxWidth: 900 }}>
        {loadError && <p role="alert" style={{ color: "#b42318" }}>{loadError}</p>}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <Field label="Course">
            <select required value={form.course} onChange={(e) => setField("course", e.target.value)}>
              <option value="">Select a course</option>
              {courses.map((c) => <option key={c._id} value={c._id}>{c.code} - {c.name}</option>)}
            </select>
          </Field>
          <Field label="Academic term">
            <select required value={form.term} onChange={(e) => setField("term", e.target.value)}>
              <option value="">Select a term</option>
              {terms.map((t) => <option key={t._id} value={t._id}>{termName(t)}</option>)}
            </select>
          </Field>
          <Field label="Instructor(s)">
            <input value={form.instructors} onChange={(e) => setField("instructors", e.target.value)}
              placeholder="Separate several names with commas" />
          </Field>
        </div>

        <h3>Eligible major / semester groups</h3>
        {form.eligibleGroups.map((g, i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 8 }}>
            <Field label="Major">
              <select value={g.major} onChange={(e) => setRow("eligibleGroups", i, "major", e.target.value)}>
                {MAJORS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Semester">
              <input type="number" min="1" max="10" required value={g.semester}
                onChange={(e) => setRow("eligibleGroups", i, "semester", e.target.value)} />
            </Field>
            {form.eligibleGroups.length > 1 && (
              <button type="button" onClick={() => removeRow("eligibleGroups", i)}>Remove</button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => addRow("eligibleGroups", EMPTY_GROUP)}>Add group</button>

        <h3>Lecture, tutorial and lab slots</h3>
        {form.slots.map((s, i) => (
          <div key={i} style={{ border: "1px solid #e4e7eb", borderRadius: 6, padding: 12, marginBottom: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
              <Field label="Type">
                <select value={s.type} onChange={(e) => setRow("slots", i, "type", e.target.value)}>
                  {SLOT_TYPES.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}
                </select>
              </Field>
              <Field label="Group number">
                <input type="number" min="1" required value={s.groupNumber}
                  onChange={(e) => setRow("slots", i, "groupNumber", e.target.value)} />
              </Field>
              <Field label="Day">
                <select value={s.day} onChange={(e) => setRow("slots", i, "day", e.target.value)}>
                  {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Room">
                <input required value={s.room} placeholder="C3.101" onChange={(e) => setRow("slots", i, "room", e.target.value)} />
              </Field>
              <Field label="Start time">
                <input type="time" required value={s.startTime} onChange={(e) => setRow("slots", i, "startTime", e.target.value)} />
              </Field>
              <Field label="End time">
                <input type="time" required value={s.endTime} onChange={(e) => setRow("slots", i, "endTime", e.target.value)} />
              </Field>
              <Field label="Maximum capacity">
                <input type="number" min="1" required value={s.maxCapacity}
                  onChange={(e) => setRow("slots", i, "maxCapacity", e.target.value)} />
              </Field>
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                {form.slots.length > 1 && (
                  <button type="button" onClick={() => removeRow("slots", i)}>Remove slot</button>
                )}
              </div>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => addRow("slots", EMPTY_SLOT)}>Add slot</button>

        {formError && <p role="alert" style={{ color: "#b42318" }}>{formError}</p>}

        <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
          <button type="submit" disabled={saving}>{saving ? "Saving..." : "Create offering"}</button>
          <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Page: pick a term, list its offerings, open one, or create a new one ----------
export default function Offerings() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState("");
  const [offerings, setOfferings] = useState([]);
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState("list"); // "list" | "new" | "detail"
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get("/terms");
        setTerms(data);
        if (data.length) setTermId(data[0]._id);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingTerms(false);
      }
    })();
  }, []);

  async function loadOfferings(id) {
    if (!id) return;
    setLoading(true);
    try {
      setOfferings(await api.get(`/offerings?term=${id}`));
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOfferings(termId);
  }, [termId]);

  async function openOffering(id) {
    try {
      setSelected(await api.get(`/offerings/${id}`));
      setView("detail");
      setNotice("");
    } catch (err) {
      setError(err.message);
    }
  }

  function created(offering) {
    const code = offering.course ? offering.course.code : "Offering";
    setNotice(`${code} offering created as a draft.`);
    setView("list");
    if (offering.term && offering.term._id !== termId) setTermId(offering.term._id);
    else loadOfferings(termId);
  }

  if (view === "new") {
    return <OfferingForm terms={terms} defaultTermId={termId} onCancel={() => setView("list")} onCreated={created} />;
  }
  if (view === "detail" && selected) {
    return <OfferingDetail offering={selected} onBack={() => setView("list")} />;
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Course offerings</h1>
        <button onClick={() => { setNotice(""); setView("new"); }} disabled={terms.length === 0}>Create offering</button>
      </div>

      {notice && <p role="status" style={{ color: "#067647" }}>{notice}</p>}
      {loadingTerms && <p>Loading terms...</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {!loadingTerms && !error && terms.length === 0 && (
        <p>No academic terms yet. Create a term on the Academic terms page first.</p>
      )}

      {terms.length > 0 && (
        <label style={{ ...fieldStyle, maxWidth: 280, marginBottom: 16 }}>
          <span>Academic term</span>
          <select value={termId} onChange={(e) => setTermId(e.target.value)}>
            {terms.map((t) => <option key={t._id} value={t._id}>{termName(t)}</option>)}
          </select>
        </label>
      )}

      {loading && <p>Loading offerings...</p>}
      {!loading && !error && terms.length > 0 && offerings.length === 0 && (
        <p>No offerings for this term yet. Use "Create offering" to add one.</p>
      )}

      {!loading && offerings.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", background: "#fff" }}>
            <thead>
              <tr>
                {["Course", "Status", "Instructors", "Eligible groups", "Slots", ""].map((h) => (
                  <th key={h} style={cell}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {offerings.map((o) => (
                <tr key={o._id}>
                  <td style={cell}><strong>{o.course ? o.course.code : "Deleted course"}</strong>{o.course ? ` - ${o.course.name}` : ""}</td>
                  <td style={cell}><StatusBadge status={o.status} /></td>
                  <td style={cell}>{o.instructors.length ? o.instructors.join(", ") : "-"}</td>
                  <td style={cell}>{groupsText(o.eligibleGroups)}</td>
                  <td style={cell}>{o.slots.length}</td>
                  <td style={cell}><button onClick={() => openOffering(o._id)}>View details</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}