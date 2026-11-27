import { useEffect, useState } from "react";
import { api } from "../api/client";
import DuplicateOfferings from "../components/DuplicateOfferings";
import { confirmDialog } from "../components/confirmDialog";

// Owner: M7 - requirements 22 (create), 23 (view), 25 (update), 26 (delete), 27 (publish / unpublish) for course offerings.

const MAJORS = ["CS", "DMET"];
const SLOT_TYPES = ["lecture", "tutorial", "lab"];
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

const EMPTY_GROUP = { major: "CS", semester: 1 };
const EMPTY_SLOT = { type: "lecture", groupNumber: 1, day: "Saturday", startTime: "08:30", endTime: "10:00", room: "", maxCapacity: "" };

const fieldStyle = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14 };
const cell = { textAlign: "left", padding: "8px 12px", borderBottom: "1px solid var(--chip)" };
const box = { background: "#fff", padding: 12, borderRadius: 6 };

const termName = (t) => `${t.season} ${t.academicYear}`;
const groupsText = (groups) => groups.map((g) => `${g.major} sem ${g.semester}`).join(", ");
const typeName = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function StatusBadge({ status }) {
  const published = status === "published";
  return (
    <span style={{
      padding: "2px 8px", borderRadius: 10, fontSize: 12,
      background: published ? "#d1fadf" : "var(--chip)", color: published ? "#067647" : "var(--ink-2)",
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

// ---------- Req 25: add or edit one slot ----------
function SlotForm({ initial, title, submitLabel, onSubmit, onCancel }) {
  const [s, setS] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (name, value) => setS({ ...s, [name]: value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        type: s.type, groupNumber: Number(s.groupNumber), day: s.day,
        startTime: s.startTime, endTime: s.endTime, room: s.room.trim(), maxCapacity: Number(s.maxCapacity),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1>{title}</h1>
      <form onSubmit={submit} style={{ ...box, maxWidth: 1240 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          <Field label="Type">
            <select value={s.type} onChange={(e) => set("type", e.target.value)}>
              {SLOT_TYPES.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}
            </select>
          </Field>
          <Field label="Group number">
            <input type="number" min="1" required value={s.groupNumber} onChange={(e) => set("groupNumber", e.target.value)} />
          </Field>
          <Field label="Day">
            <select value={s.day} onChange={(e) => set("day", e.target.value)}>
              {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
          <Field label="Room">
            <input required value={s.room} placeholder="C3.101" onChange={(e) => set("room", e.target.value)} />
          </Field>
          <Field label="Start time">
            <input type="time" required value={s.startTime} onChange={(e) => set("startTime", e.target.value)} />
          </Field>
          <Field label="End time">
            <input type="time" required value={s.endTime} onChange={(e) => set("endTime", e.target.value)} />
          </Field>
          <Field label="Maximum capacity">
            <input type="number" min="1" required value={s.maxCapacity} onChange={(e) => set("maxCapacity", e.target.value)} />
          </Field>
        </div>
        {initial.assignedCount > 0 && (
          <p style={{ color: "var(--muted)", fontSize: 14 }}>
            {initial.assignedCount} student(s) are assigned to this slot, so the capacity cannot go below that.
          </p>
        )}

        {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}

        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="submit" disabled={saving}>{saving ? "Saving..." : submitLabel}</button>
          <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Req 25: edit the instructors and eligible groups of an offering ----------
function OfferingEditForm({ offering, onSubmit, onCancel }) {
  const [instructors, setInstructors] = useState(offering.instructors.join(", "));
  const [groups, setGroups] = useState(offering.eligibleGroups.map((g) => ({ ...g })));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const setGroup = (i, name, value) => setGroups(groups.map((g, idx) => (idx === i ? { ...g, [name]: value } : g)));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        instructors: instructors.split(",").map((n) => n.trim()).filter(Boolean),
        eligibleGroups: groups.map((g) => ({ major: g.major, semester: Number(g.semester) })),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1>Edit {offering.course ? offering.course.code : "offering"}</h1>
      <form onSubmit={submit} style={{ ...box, maxWidth: 700 }}>
        <Field label="Instructor(s)">
          <input value={instructors} onChange={(e) => setInstructors(e.target.value)}
            placeholder="Separate several names with commas" />
        </Field>

        <h3>Eligible major / semester groups</h3>
        {groups.map((g, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 8 }}>
            <Field label="Major">
              <select value={g.major} onChange={(e) => setGroup(i, "major", e.target.value)}>
                {MAJORS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Semester">
              <input type="number" min="1" max="10" required value={g.semester}
                onChange={(e) => setGroup(i, "semester", e.target.value)} />
            </Field>
            {groups.length > 1 && (
              <button type="button" onClick={() => setGroups(groups.filter((_, idx) => idx !== i))}>Remove</button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => setGroups([...groups, { ...EMPTY_GROUP }])}>Add group</button>

        {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}

        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
          <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Req 23 view, 25 update, 26 delete, 27 publish: one offering with all of its slots ----------
function OfferingDetail({ offering, onBack, onChange, onDeleted }) {
  const [mode, setMode] = useState("view"); // "view" | "edit" | "slot"
  const [editingSlot, setEditingSlot] = useState(null); // null = adding a new slot
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const published = offering.status === "published";
  // The server also says what still uses the offering / a slot (req 26), so the delete buttons can explain themselves.
  const refresh = async () => onChange(await api.get(`/offerings/${offering._id}`));
  const title = offering.course ? `${offering.course.code} - ${offering.course.name}` : "Deleted course";

  async function act(fn, success) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(success);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const togglePublish = () =>
    act(async () => {
      await api.patch(`/offerings/${offering._id}/status`, { status: published ? "draft" : "published" });
      await refresh();
    }, published ? "Offering unpublished." : "Offering published.");

  const removeSlot = async (slot) => {
    if (!(await confirmDialog(`Delete ${typeName(slot.type)} group ${slot.groupNumber}?`, { title: "Delete slot", confirmLabel: "Delete" }))) return;
    act(async () => {
      await api.delete(`/offerings/${offering._id}/slots/${slot._id}`);
      await refresh();
    }, "Slot deleted.");
  };

  async function removeOffering() {
    if (!(await confirmDialog(`Delete the whole ${title} offering and all of its slots?`, { title: "Delete offering", confirmLabel: "Delete" }))) return;
    setBusy(true);
    setError("");
    setNotice("");
    api.delete(`/offerings/${offering._id}`)
      .then((res) => onDeleted(res.message))
      .catch((err) => { setError(err.message); setBusy(false); });
  }

  async function saveOffering(payload) {
    await api.put(`/offerings/${offering._id}`, payload);
    await refresh();
    setNotice("Offering updated.");
    setMode("view");
  }

  async function saveSlot(payload) {
    if (editingSlot) await api.put(`/offerings/${offering._id}/slots/${editingSlot._id}`, payload);
    else await api.post(`/offerings/${offering._id}/slots`, payload);
    await refresh();
    setNotice(editingSlot ? "Slot updated." : "Slot added.");
    setMode("view");
  }

  if (mode === "edit") {
    return <OfferingEditForm offering={offering} onSubmit={saveOffering} onCancel={() => setMode("view")} />;
  }
  if (mode === "slot") {
    return (
      <SlotForm
        initial={editingSlot ? { ...editingSlot } : { ...EMPTY_SLOT }}
        title={editingSlot ? `Edit ${typeName(editingSlot.type)} group ${editingSlot.groupNumber}` : "Add slot"}
        submitLabel={editingSlot ? "Save changes" : "Add slot"}
        onSubmit={saveSlot}
        onCancel={() => setMode("view")}
      />
    );
  }

  return (
    <div>
      <button onClick={onBack}>&larr; Back to offerings</button>
      <h1>{title}</h1>

      {notice && <p role="status" style={{ color: "#067647" }}>{notice}</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}

      <div style={{ ...box, marginBottom: 8 }}>
        <p><strong>Term:</strong> {offering.term ? termName(offering.term) : "-"}</p>
        <p><strong>Status:</strong> <StatusBadge status={offering.status} /></p>
        <p><strong>Instructors:</strong> {offering.instructors.length ? offering.instructors.join(", ") : "None assigned"}</p>
        <p><strong>Eligible groups:</strong> {groupsText(offering.eligibleGroups)}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={togglePublish} disabled={busy}>{published ? "Unpublish" : "Publish"}</button>
          <button onClick={() => setMode("edit")} disabled={busy}>Edit offering</button>
          <button onClick={removeOffering} disabled={busy || Boolean(offering.deleteBlockedReason)}
            title={offering.deleteBlockedReason || ""}>Delete offering</button>
        </div>
        {offering.deleteBlockedReason && (
          <p style={{ color: "var(--muted)", fontSize: 14 }}>
            This offering cannot be deleted. {offering.deleteBlockedReason}
          </p>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2>Lecture, tutorial and lab slots</h2>
        <button onClick={() => { setEditingSlot(null); setNotice(""); setMode("slot"); }} disabled={busy}>Add slot</button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", background: "#fff" }}>
          <thead>
            <tr>
              {["Type", "Group", "Day", "Time", "Room", "Max capacity", "Assigned", "Remaining", ""].map((h) => (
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
                <td style={cell}>
                  <button onClick={() => { setEditingSlot(s); setNotice(""); setMode("slot"); }} disabled={busy}>Edit</button>{" "}
                  <button onClick={() => removeSlot(s)} disabled={busy || Boolean(s.deleteBlockedReason)}
                    title={s.deleteBlockedReason || ""}>Delete</button>
                  {s.deleteBlockedReason && (
                    <div style={{ color: "var(--muted)", fontSize: 12, maxWidth: 260 }}>{s.deleteBlockedReason}</div>
                  )}
                </td>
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
      <form onSubmit={submit} style={{ ...box, maxWidth: 1240 }}>
        {loadError && <p role="alert" style={{ color: "#b42318" }}>{loadError}</p>}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 8 }}>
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
          <div key={i} style={{ border: "1px solid var(--chip)", borderRadius: 6, padding: 8, marginBottom: 6 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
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

        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="submit" disabled={saving}>{saving ? "Saving..." : "Create offering"}</button>
          <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Page: pick a term, list its offerings, open one, create a new one, publish a whole term ----------
export default function Offerings() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState("");
  const [offerings, setOfferings] = useState([]);
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState("list"); // "list" | "new" | "duplicate" | "detail"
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
      setActionError("");
    } catch (err) {
      setActionError(err.message);
    }
  }

  function backToList() {
    setView("list");
    loadOfferings(termId);
  }

  function created(offering) {
    const code = offering.course ? offering.course.code : "Offering";
    setNotice(`${code} offering created as a draft.`);
    setView("list");
    if (offering.term && offering.term._id !== termId) setTermId(offering.term._id);
    else loadOfferings(termId);
  }

  function duplicated(result) {
    const targetId = result.targetTerm && result.targetTerm._id;
    setNotice(
      `Copied ${result.copied.length} offering(s); skipped ${result.skipped.length} already in the target term.`
    );
    setView("list");
    if (targetId && targetId !== termId) setTermId(targetId);
    else if (targetId) loadOfferings(targetId);
  }

  function deleted(message) {
    setNotice(message);
    backToList();
  }

  // Req 27: publish every draft offering of the term, or unpublish every published one.
  async function changeTermStatus(status) {
    const term = terms.find((t) => t._id === termId);
    const verb = status === "published" ? "Publish all draft" : "Unpublish all published";
    if (!(await confirmDialog(`${verb} offerings for ${term ? termName(term) : "this term"}?`, { title: status === "published" ? "Publish offerings" : "Unpublish offerings", confirmLabel: status === "published" ? "Publish" : "Unpublish" }))) return;
    setActionError("");
    setNotice("");
    try {
      const res = await api.patch(`/offerings/term/${termId}/status`, { status });
      setNotice(res.message);
      await loadOfferings(termId);
    } catch (err) {
      setActionError(err.message);
    }
  }

  if (view === "new") {
    return <OfferingForm terms={terms} defaultTermId={termId} onCancel={() => setView("list")} onCreated={created} />;
  }
  if (view === "duplicate") {
    return <DuplicateOfferings onCancel={() => setView("list")} onDuplicated={duplicated} />;
  }
  if (view === "detail" && selected) {
    return <OfferingDetail offering={selected} onBack={backToList} onChange={setSelected} onDeleted={deleted} />;
  }

  const draftCount = offerings.filter((o) => o.status === "draft").length;
  const publishedCount = offerings.filter((o) => o.status === "published").length;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Course offerings</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => { setNotice(""); setActionError(""); setView("duplicate"); }} disabled={terms.length < 2}>
            Duplicate offerings
          </button>
          <button onClick={() => { setNotice(""); setActionError(""); setView("new"); }} disabled={terms.length === 0}>Create offering</button>
        </div>
      </div>

      {notice && <p role="status" style={{ color: "#067647" }}>{notice}</p>}
      {actionError && <p role="alert" style={{ color: "#b42318" }}>{actionError}</p>}
      {loadingTerms && <p>Loading terms...</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {!loadingTerms && !error && terms.length === 0 && (
        <p>No academic terms yet. Create a term on the Academic terms page first.</p>
      )}

      {terms.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 8 }}>
          <label style={{ ...fieldStyle, minWidth: 220 }}>
            <span>Academic term</span>
            <select value={termId} onChange={(e) => setTermId(e.target.value)}>
              {terms.map((t) => <option key={t._id} value={t._id}>{termName(t)}</option>)}
            </select>
          </label>
          <button onClick={() => changeTermStatus("published")} disabled={draftCount === 0}>Publish all drafts</button>
          <button onClick={() => changeTermStatus("draft")} disabled={publishedCount === 0}>Unpublish all</button>
        </div>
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
