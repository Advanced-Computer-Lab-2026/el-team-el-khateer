import { useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

// Owner: M1 - requirement 10 (activate / deactivate an account).
// Usage: <AccountStatusButton student={student} onChanged={(updated) => ...} />
// `student` must contain _id, fullName and isActive. Only administrators see it.
export default function AccountStatusButton({ student, onChanged }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user || user.role !== 'administrator') return null;
  // If the details endpoint doesn't return isActive yet, show nothing instead of a wrong status.
  if (typeof student.isActive !== 'boolean') return null;

  const isSelf = String(user._id) === String(student._id);
  const makeActive = !student.isActive;

  async function handleClick() {
    const verb = makeActive ? 'activate' : 'deactivate';
    if (!window.confirm(`Are you sure you want to ${verb} ${student.fullName}'s account?`)) return;

    setBusy(true);
    setError('');
    try {
      const data = await api.patch(`/auth/users/${student._id}/status`, { isActive: makeActive });
      onChanged(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: '1rem' }}>
      <p>
        <strong>Account Status:</strong> {student.isActive ? 'Active' : 'Inactive'}
      </p>
      {!isSelf && (
        <button type="button" onClick={handleClick} disabled={busy}>
          {busy ? 'Saving...' : makeActive ? 'Activate account' : 'Deactivate account'}
        </button>
      )}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    </div>
  );
}