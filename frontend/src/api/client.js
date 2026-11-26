// Every API call goes through here so the token and errors are handled in one place.
// Usage:  const students = await api.get('/students');
//         await api.post('/auth/login', { email, password });
const BASE = '/api';

async function request(method, path, body) {
  const token = localStorage.getItem('token');
  // A FormData body (file upload) is sent as is; the browser sets the multipart header itself.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data; // the full error body, e.g. the row-level errors of a CSV import
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
};
