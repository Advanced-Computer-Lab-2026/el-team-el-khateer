import { useEffect, useState } from 'react';
import { api } from '../api/client';
import AdvisorAssignments from '../components/AdvisorAssignments';

// Owner: M3 - requirements 11, 12, 14.
// The Coordinator adds/removes advisors from the advising system using their GUC email (Reqs 11, 12)
// and assigns/reassigns advisors to advising students (Req 14, see components/AdvisorAssignments.jsx).

const RED = '#b42318';
const GREEN = '#027a48';
const cell = { padding: 6 };

// Styles for the in-page "Are you sure?" box (Req 12)
const OVERLAY = {
  position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.4)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const BOX = { background: '#fff', borderRadius: 8, padding: 20, width: 420, maxWidth: '90%' };
const DANGER_BUTTON = { background: '#b42318', color: '#fff', border: 'none', borderRadius: 4, padding: '6px 14px' };

export default function Advisors() {
  const [advisors, setAdvisors] = useState(null); // every advisor account (null = still loading)
  const [listError, setListError] = useState('');

  const [email, setEmail] = useState('');
  const [lookedUp, setLookedUp] = useState(null); // result of the Find button (Req 11)
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0); // tells the assignments section to reload
  const [toRemove, setToRemove] = useState(null); // advisor waiting for the Coordinator to confirm removal

  // Load every advisor account, including removed ones
  async function loadAdvisors() {
    try {
      setAdvisors(await api.get('/advisors?all=true'));
      setListError('');
    } catch (err) {
      setListError(err.message);
    }
  }

  useEffect(() => {
    loadAdvisors();
  }, []);

  const inSystem = (advisors || []).filter((a) => a.isInAdvisingSystem);
  const removed = (advisors || []).filter((a) => !a.isInAdvisingSystem);

  // Req 11: as soon as the typed email matches an advisor, show their full name
  const typed = email.trim().toLowerCase();
  const matched = (advisors || []).find((a) => a.email === typed);
  const selected = matched || lookedUp;

  // Find button / Enter: asks the server (shows the 400/404 message for unknown emails)
  async function handleFind(e) {
    e.preventDefault();
    if (matched) return; // already shown from the loaded list
    setMessage({ type: '', text: '' });
    setBusy(true);
    try {
      setLookedUp(await api.get(`/advisors/lookup?email=${encodeURIComponent(typed)}`));
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Runs an add/remove request, shows the result and refreshes the lists
  async function runAction(request) {
    setMessage({ type: '', text: '' });
    setBusy(true);
    try {
      const data = await request();
      setMessage({ type: 'success', text: data.message });
      setLookedUp(null);
      await loadAdvisors();
      setRefreshKey((k) => k + 1); // added/removed advisors change the assign dropdown
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Req 11: add an advisor to the advising system
  function handleAdd(advisor) {
    runAction(() => api.post('/advisors', { email: advisor.email }));
  }

  // Req 12: remove an advisor from the advising system.
  // First open the confirmation box; the removal only happens after "Remove" is clicked.
  function handleRemove(advisor) {
    setToRemove(advisor);
  }

  function confirmRemove() {
    const advisor = toRemove;
    setToRemove(null); // close the box
    runAction(() => api.delete(`/advisors/${encodeURIComponent(advisor.email)}`));
  }

  // One table, reused for "in the system" and "removed"
  function advisorTable(rows, actionLabel, onAction) {
    return (
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={{ ...cell, textAlign: 'left' }}>Name</th>
            <th style={{ ...cell, textAlign: 'left' }}>GUC email</th>
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.email} style={{ borderTop: '1px solid var(--chip)' }}>
              <td style={cell}>{a.fullName}</td>
              <td style={cell}>{a.email}</td>
              <td style={{ ...cell, textAlign: 'right' }}>
                <button onClick={() => onAction(a)} disabled={busy}>
                  {actionLabel}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <h2>Advisors</h2>

      {/* ---- Add or remove using the GUC email (Reqs 11, 12) ---- */}
      <section style={{ marginBottom: 32 }}>
        <h3>Add or remove an advisor</h3>
        <form onSubmit={handleFind} style={{ display: 'flex', gap: 8 }}>
          <input
            type="email"
            list="advisor-emails"
            placeholder="Start typing an advisor's GUC email, e.g. meriam.khalifa@guc.edu.eg"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setLookedUp(null);
              setMessage({ type: '', text: '' });
            }}
            required
            style={{ flex: 1, padding: 6 }}
          />
          {/* Suggestions shown by the browser while typing */}
          <datalist id="advisor-emails">
            {(advisors || []).map((a) => (
              <option key={a.email} value={a.email}>
                {a.fullName}
              </option>
            ))}
          </datalist>
          <button type="submit" disabled={busy}>
            Find
          </button>
        </form>

        {selected && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              border: '1px solid var(--border-strong)',
              borderRadius: 4,
              background: '#fff',
            }}
          >
            <div>
              <strong>{selected.fullName}</strong> ({selected.email})
            </div>
            <p style={{ margin: '6px 0' }}>
              Status: {selected.isInAdvisingSystem ? 'In the advising system' : 'Not in the advising system'}
            </p>
            {selected.isInAdvisingSystem ? (
              <button onClick={() => handleRemove(selected)} disabled={busy}>
                Remove from advising system
              </button>
            ) : (
              <button onClick={() => handleAdd(selected)} disabled={busy}>
                Add to advising system
              </button>
            )}
          </div>
        )}

        {message.text && (
          <p
            role={message.type === 'error' ? 'alert' : 'status'}
            style={{ color: message.type === 'error' ? RED : GREEN }}
          >
            {message.text}
          </p>
        )}
      </section>

      {listError && (
        <p role="alert" style={{ color: RED }}>
          {listError}
        </p>
      )}
      {!advisors && !listError && <p>Loading advisors...</p>}

      {advisors && (
        <>
          {/* ---- Advisors in the advising system ---- */}
          <section style={{ marginBottom: 32 }}>
            <h3>In the advising system ({inSystem.length})</h3>
            {inSystem.length === 0 ? (
              <p>No advisors in the advising system.</p>
            ) : (
              advisorTable(inSystem, 'Remove', handleRemove)
            )}
          </section>

          {/* ---- Removed advisors (can be added back) ---- */}
          <section style={{ marginBottom: 32 }}>
            <h3>Removed from the advising system ({removed.length})</h3>
            {removed.length === 0 ? (
              <p>No removed advisors.</p>
            ) : (
              advisorTable(removed, 'Add back', handleAdd)
            )}
          </section>
        </>
      )}

      {/* ---- Assign advisors to advising students (Req 14) ---- */}
      <section>
        <h3>Assign advisors to advising students</h3>
        <AdvisorAssignments refreshKey={refreshKey} />
        
      {/* ---- In-page "Are you sure?" box for removing an advisor (Req 12) ---- */}
      {toRemove && (
        <div style={OVERLAY} onClick={() => setToRemove(null)}>
          <div style={BOX} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Remove advisor?</h3>
            <p>
              Remove <strong>{toRemove.fullName}</strong> ({toRemove.email}) from the advising system?
              Their assigned students will become unassigned until you choose a new advisor.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setToRemove(null)}>Cancel</button>
              <button type="button" onClick={confirmRemove} style={DANGER_BUTTON}>Remove</button>
            </div>
          </div>
        </div>
      )}
      </section>
    </div>
  );
}