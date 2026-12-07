import { useEffect, useState } from 'react';
import Section from '../components/Section';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { MUTED, RED } from '../components/schedule/styles';

// Owner: M9 - requirement 116: connect a Google Calendar (OAuth, no password is ever asked for) and sync the
// processed schedule as recurring weekly events for the teaching period.
// A student can only connect once their schedule is processed.
export default function CalendarSync() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState(''); // '' | 'remove' | 'disconnect'

  const load = () =>
    api
      .get('/calendar/status')
      .then((s) => setStatus(s))
      .catch((err) => setError(err.message));

  useEffect(() => {
    // Google sends the student back here with ?connected=1 or ?error=...
    if (params.get('connected')) setMessage('Google Calendar connected. You can now sync your schedule.');
    if (params.get('error')) setError(params.get('error'));
    if (params.get('connected') || params.get('error')) setParams({}, { replace: true });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (name, fn) => {
    setBusy(name);
    setError('');
    setMessage('');
    setConfirming('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
      load();
    }
  };

  const connect = () =>
    run('connect', async () => {
      const { url } = await api.get('/calendar/google/connect');
      window.location.href = url; // Google's own sign-in page
    });

  const sync = () =>
    run('sync', async () => {
      const r = await api.post('/calendar/google/sync', {});
      setMessage(
        `Synced ${r.term}: ${r.created} event(s) created, ${r.updated} updated` +
          (r.removed ? `, ${r.removed} removed` : '') +
          '.'
      );
    });

  const removeEvents = () =>
    run('remove', async () => {
      const r = await api.post('/calendar/google/remove', {});
      setMessage(`${r.removed} event(s) removed from your calendar.`);
    });

  const disconnect = () =>
    run('disconnect', async () => {
      await api.post('/calendar/google/disconnect', {});
      setMessage('Google Calendar disconnected.');
    });

  const connected = status && status.connected;
  const processed = status && status.scheduleProcessed;

  return (
    <div className="sections"><Section title="Calendar sync">
    <div className="center-block">
      <h1>Calendar sync</h1>
      <p style={{ color: MUTED }}>
        Connect your Google Calendar and your processed schedule is added as weekly recurring events for the teaching
        period{status ? ` (${status.timezone} time)` : ''}. Each event shows the course, slot type, time, room and
        instructor. You sign in on Google&apos;s own page: this platform never sees or stores your Google password.
      </p>

      {error && <p style={{ color: RED }}>{error}</p>}
      {message && (
        <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>{message}</p>
      )}
      {!status && !error && <p>Loading...</p>}

      {status && !status.configured && (
        <p style={{ color: RED }}>Google Calendar is not set up on this server yet (missing Google credentials).</p>
      )}

      {/* Not connected: the student can only connect once their schedule is processed. */}
      {status && status.configured && !connected && !processed && (
        <p>Your schedule has not been processed yet. You can connect your Google Calendar once it is.</p>
      )}

      {status && status.configured && !connected && processed && (
        <button onClick={connect} disabled={busy !== ''}>
          {busy === 'connect' ? 'Opening Google...' : 'Connect Google Calendar'}
        </button>
      )}

      {status && connected && (
        <>
          <p>
            <strong>Connected to Google Calendar.</strong>{' '}
            <span style={{ color: MUTED }}>
              {status.lastSyncedAt
                ? `Last synced ${new Date(status.lastSyncedAt).toLocaleString()} · ${status.eventCount} event(s)`
                : 'Not synced yet.'}
            </span>
          </p>

          {!processed && (
            <p style={{ color: MUTED }}>
              Your schedule is not processed right now, so it cannot be synced until it is processed again.
            </p>
          )}

          {confirming === '' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={sync} disabled={busy !== '' || !processed}>
                {busy === 'sync' ? 'Syncing...' : status.lastSyncedAt ? 'Sync again' : 'Sync my schedule'}
              </button>
              <button onClick={() => setConfirming('remove')} disabled={busy !== '' || status.eventCount === 0}>
                Remove events from my calendar
              </button>
              <button onClick={() => setConfirming('disconnect')} disabled={busy !== ''}>
                Disconnect
              </button>
            </div>
          )}

          {confirming === 'remove' && (
            <div>
              <p>Delete the class events this app added to your Google Calendar?</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={removeEvents} disabled={busy !== ''}>
                  {busy === 'remove' ? 'Removing...' : 'Yes, remove them'}
                </button>
                <button onClick={() => setConfirming('')} disabled={busy !== ''}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {confirming === 'disconnect' && (
            <div>
              <p>Disconnect Google Calendar? The events this app added will be deleted too.</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={disconnect} disabled={busy !== ''}>
                  {busy === 'disconnect' ? 'Disconnecting...' : 'Yes, disconnect'}
                </button>
                <button onClick={() => setConfirming('')} disabled={busy !== ''}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <p style={{ color: MUTED }}>
            Only a processed schedule can be synced. Syncing again updates the same events instead of adding copies.
          </p>
        </>
      )}
    </div>
    </Section></div>
  );
}
