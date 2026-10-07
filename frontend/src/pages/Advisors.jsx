import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M3 - requirements 11, 12 (Req 14 assign/reassign will be added to this page later).
// The Coordinator adds/removes advisors from the advising system using their GUC email.

const RED = '#b42318';
const GREEN = '#027a48';

export default function Advisors() {
  const [advisors, setAdvisors] = useState(null); // null = still loading
  const [listError, setListError] = useState('');

  const [email, setEmail] = useState('');
  const [found, setFound] = useState(null); // advisor returned by the lookup (Req 11)
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  // Load the advisors currently in the advising system
  async function loadAdvisors() {
    try {
      setAdvisors(await api.get('/advisors'));
      setListError('');
    } catch (err) {
      setListError(err.message);
    }
  }

  useEffect(() => {
    loadAdvisors();
  }, []);

  // Req 11: show the advisor's full name when a valid email is entered
  async function handleFind(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    setFound(null);
    setBusy(true);
    try {
      setFound(await api.get(`/advisors/lookup?email=${encodeURIComponent(email)}`));
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Runs an add/remove request, shows the result and refreshes the list
  async function runAction(request) {
    setMessage({ type: '', text: '' });
    setBusy(true);
    try {
      const data = await request();
      setMessage({ type: 'success', text: data.message });
      // Keep the lookup card up to date if it shows the same advisor
      setFound((current) =>
        current && current.email === data.advisor.email ? data.advisor : current
      );
      await loadAdvisors();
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

  // Req 12: remove an advisor from the advising system (asks for confirmation first)
  function handleRemove(advisor) {
    if (!window.confirm(`Remove ${advisor.fullName} from the advising system?`)) return;
    runAction(() => api.delete(`/advisors/${encodeURIComponent(advisor.email)}`));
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
            placeholder="Advisor's GUC email, e.g. advisor1@guc.edu.eg"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFound(null);
            }}
            required
            style={{ flex: 1, padding: 6 }}
          />
          <button type="submit" disabled={busy}>
            Find
          </button>
        </form>

        {found && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              border: '1px solid #cbd2d9',
              borderRadius: 4,
              background: '#fff',
            }}
          >
            <div>
              <strong>{found.fullName}</strong> ({found.email})
            </div>
            <p style={{ margin: '6px 0' }}>
              Status: {found.isInAdvisingSystem ? 'In the advising system' : 'Not in the advising system'}
            </p>
            {found.isInAdvisingSystem ? (
              <button onClick={() => handleRemove(found)} disabled={busy}>
                Remove from advising system
              </button>
            ) : (
              <button onClick={() => handleAdd(found)} disabled={busy}>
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

      {/* ---- Advisors currently in the advising system ---- */}
      <section>
        <h3>Advisors in the advising system {advisors && `(${advisors.length})`}</h3>
        {listError && (
          <p role="alert" style={{ color: RED }}>
            {listError}
          </p>
        )}
        {!advisors && !listError && <p>Loading advisors...</p>}
        {advisors && advisors.length === 0 && <p>No advisors in the advising system yet.</p>}
        {advisors && advisors.length > 0 && (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: 6 }}>Name</th>
                <th style={{ textAlign: 'left', padding: 6 }}>GUC email</th>
                <th style={{ padding: 6 }} />
              </tr>
            </thead>
            <tbody>
              {advisors.map((a) => (
                <tr key={a.email} style={{ borderTop: '1px solid #e4e7eb' }}>
                  <td style={{ padding: 6 }}>{a.fullName}</td>
                  <td style={{ padding: 6 }}>{a.email}</td>
                  <td style={{ padding: 6, textAlign: 'right' }}>
                    <button onClick={() => handleRemove(a)} disabled={busy}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}