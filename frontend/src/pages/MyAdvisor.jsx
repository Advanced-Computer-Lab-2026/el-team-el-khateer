import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M3 - requirement 15: an advising student views the name and GUC email of their assigned advisor.

export default function MyAdvisor() {
  const { user } = useAuth();
  const isAdvising = user && user.studentType === 'advising';

  const [advisor, setAdvisor] = useState(undefined); // undefined = still loading, null = none assigned
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdvising) return; // the menu item is shown to all students, but only advising students have advisors
    api
      .get('/advisors/me')
      .then((data) => setAdvisor(data.advisor))
      .catch((err) => setError(err.message));
  }, [isAdvising]);

  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(advisor.email);
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable (e.g. an insecure context): the address is still shown to copy by hand
    }
  }

  const initials = (name = '') =>
    name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

  if (!isAdvising) {
    return (
      <div className="page-narrow">
        <h2>Contact your advisor</h2>
        <p className="empty-note">Advisors are assigned to advising students only.</p>
      </div>
    );
  }

  return (
    <div className="page-narrow">
      <h2>Contact your advisor</h2>
      <p style={{ color: 'var(--muted)' }}>
        Email your advisor about your schedule, extra hours or graduation plan.
      </p>

      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!error && advisor === undefined && <p>Loading your advisor...</p>}
      {!error && advisor === null && (
        <section className="panel">
          <p className="empty-note">
            You don&apos;t have an assigned advisor yet. The Coordinator assigns advisors, and yours will appear here once they do.
          </p>
        </section>
      )}
      {!error && advisor && (
        <section className="panel" aria-label="Your advisor">
          <div className="contact">
            <span className="avatar" aria-hidden="true">{initials(advisor.fullName)}</span>
            <div>
              <div className="contact-name">{advisor.fullName}</div>
              <div className="contact-role">Your assigned advisor</div>
            </div>
          </div>
          <dl className="dl" style={{ borderTop: '1px solid var(--border)' }}>
            <div>
              <dt>GUC email</dt>
              <dd>{advisor.email}</dd>
            </div>
          </dl>
          <div className="panel-actions">
            <a className="btn btn-primary" href={`mailto:${advisor.email}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
              Email your advisor
            </a>
            <button type="button" className="btn" onClick={copyEmail} aria-live="polite">
              {copied ? 'Copied' : 'Copy email'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
