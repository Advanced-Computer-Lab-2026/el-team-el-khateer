// Owner: M1. Holds the logged-in user + token. Everyone reads it with useAuth().
// The backend login/logout endpoints are built in feature/auth-login-logout.
import { createContext, useContext, useState } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
  });

  async function login(email, password) {
    const data = await api.post('/auth/login', { email, password }); // expects { token, user }
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    try {
      await api.post('/auth/logout'); // tell the server (needs the token, so call it first)
    } catch {
      // Even if the call fails (expired token, server down) we still log out locally.
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
