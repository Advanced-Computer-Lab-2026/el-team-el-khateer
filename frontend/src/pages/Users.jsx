import { useEffect, useState } from 'react';
import { api } from '../api/client';
import AccountStatusButton from '../components/AccountStatusButton';

export default function Users() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadUsers() {
    try {
      setLoading(true);
      setError('');

      const data = await api.get('/auth/users');
      setUsers(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function handleChanged(updatedUser) {
    setUsers((currentUsers) =>
      currentUsers.map((user) =>
        String(user._id) === String(updatedUser._id)
          ? { ...user, ...updatedUser }
          : user
      )
    );
  }

  if (loading) {
    return <p>Loading users...</p>;
  }

  if (error) {
    return (
      <div>
        <h1>Users</h1>
        <p role="alert">{error}</p>
        <button type="button" onClick={loadUsers}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      <h1>Users</h1>

      <table>
        <thead>
          <tr>
            <th>Full Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Account Status</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {users.map((user) => (
            <tr key={user._id}>
              <td>{user.fullName}</td>

              <td>{user.email}</td>

              <td>{user.role}</td>

              <td>
                {user.isActive ? 'Active' : 'Inactive'}
              </td>

              <td>
                <AccountStatusButton
                  user={user}
                  onChanged={handleChanged}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}