import { useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { confirmDialog } from './confirmDialog';

export default function AccountStatusButton({ user: targetUser, onChanged }) {
  const { user: currentUser } = useAuth();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!currentUser || currentUser.role !== 'administrator') {
    return null;
  }

  if (typeof targetUser?.isActive !== 'boolean') {
    return null;
  }

  const isSelf =
    String(currentUser._id) === String(targetUser._id);

  const makeActive = !targetUser.isActive;

  async function handleClick() {
    const verb = makeActive ? 'activate' : 'deactivate';

    if (
      !(await confirmDialog(
        `Are you sure you want to ${verb} ${targetUser.fullName}'s account?`,
        { title: makeActive ? 'Activate account' : 'Deactivate account', confirmLabel: makeActive ? 'Activate' : 'Deactivate' }
      ))
    ) {
      return;
    }

    setBusy(true);
    setError('');

    try {
      const data = await api.patch(
        `/auth/users/${targetUser._id}/status`,
        {
          isActive: makeActive,
        }
      );

      onChanged(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!isSelf && (
        <button
          type="button"
          onClick={handleClick}
          disabled={busy}
        >
          {busy
            ? 'Saving...'
            : makeActive
              ? 'Activate account'
              : 'Deactivate account'}
        </button>
      )}

      {isSelf && <span>Current account</span>}

      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
    </div>
  );
}