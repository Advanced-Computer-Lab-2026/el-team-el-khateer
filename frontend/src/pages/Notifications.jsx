import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadNotifications(requestedPage = page) {
    try {
      setLoading(true);
      const data = await api.get(`/notifications?page=${requestedPage}&limit=20`);
      setItems(Array.isArray(data) ? data : data.items || []);
      setPage(data.page || requestedPage);
      setPages(data.pages || 1);
      setUnreadCount(data.unreadCount || 0);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function markAllRead() {
    try {
      await api.patch('/notifications/read-all', {});
      await loadNotifications();
    } catch (err) {
      setError(err.message);
    }
  }

  async function markRead(id) {
    try {
      await api.patch(`/notifications/${id}/read`, {});
      await loadNotifications();
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  return (
    <div>
      <h2>Notifications</h2>
      <div style={{ marginBottom: 8 }}>
        <button onClick={markAllRead} disabled={unreadCount === 0}>Mark all as read</button>
      </div>
      {loading && <p>Loading notifications...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!loading && !error && items.length === 0 && <p>No notifications yet.</p>}
      {!loading && !error && items.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
          {items.map((item) => (
            <li
              key={item._id}
              style={{
                border: '1px solid var(--border-strong)',
                borderRadius: 8,
                padding: 8,
                background: item.isRead ? 'var(--card)' : 'var(--gold-soft)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{item.title}</strong>
                {!item.isRead && <span style={{ color: 'var(--red-dark)' }}>Unread</span>}
              </div>
              <p style={{ margin: '8px 0' }}>{item.message}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <small>{new Date(item.createdAt).toLocaleString()}</small>
                {!item.isRead && <button onClick={() => markRead(item._id)}>Mark as read</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && pages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <button onClick={() => loadNotifications(page - 1)} disabled={page <= 1}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button onClick={() => loadNotifications(page + 1)} disabled={page >= pages}>Next</button>
        </div>
      )}
    </div>
  );
}
