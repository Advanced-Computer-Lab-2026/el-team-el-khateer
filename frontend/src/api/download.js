// Owner: M6 - downloads a file (CSV, PDF...) from the API with the same login token as api/client.js.
// The api client only reads JSON, so file downloads go through here.
// Usage:  await downloadFile('/schedule-history/export?action=Reopened', 'schedule-history.csv');
const BASE = '/api';

export async function downloadFile(path, fallbackName = 'download') {
  let token = null;
  try {
    token = localStorage.getItem('token');
  } catch {
    token = null;
  }

  const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `Download failed (${res.status})`);
  }

  // Use the file name the server picked (Content-Disposition), e.g. schedule-history-2026-11-21.csv
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);

  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = match ? match[1] : fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
