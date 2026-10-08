import { useState } from 'react';
import { RED } from './styles';

// Owner: M9. Download PDF / Print buttons for a schedule.
// `basePath` is the schedule's API path, e.g. '/schedule/me' or '/schedule/students/64-10001';
// the PDF is fetched from `${basePath}/pdf` (download) or `${basePath}/print` (print).

// The PDF endpoints need the login token, so the file is fetched (not linked) and turned into a blob URL
async function fetchPdf(path) {
  const token = localStorage.getItem('token');
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  const filename = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'schedule.pdf';
  return { url: URL.createObjectURL(await res.blob()), filename };
}

function downloadFile({ url, filename }) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Loads the PDF in a hidden frame and opens the browser's print dialog for it
function printFile({ url }) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      window.open(url, '_blank'); // some browsers block printing a PDF frame; open it instead
    }
  };
  document.body.appendChild(frame);
  setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 60000);
}

export default function ScheduleActions({ basePath }) {
  const [busy, setBusy] = useState(''); // 'download' | 'print' while the PDF is being fetched
  const [error, setError] = useState('');

  async function handle(kind) {
    setBusy(kind);
    setError('');
    try {
      const file = await fetchPdf(`${basePath}/${kind === 'download' ? 'pdf' : 'print'}`);
      if (kind === 'download') downloadFile(file);
      else printFile(file);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button onClick={() => handle('download')} disabled={!!busy}>
          {busy === 'download' ? 'Preparing...' : 'Download PDF'}
        </button>
        <button onClick={() => handle('print')} disabled={!!busy}>
          {busy === 'print' ? 'Preparing...' : 'Print'}
        </button>
      </div>
      {error && <p role="alert" style={{ color: RED, margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
