import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';

// Owner: M1 - requirement 1.
export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to="/profile" replace state={{ nav: true }} />; // already logged in

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/profile', { state: { nav: true } });
    } catch (err) {
      setError(err.message); // e.g. "Invalid email or password", "This account is deactivated..."
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <form className="auth-card" onSubmit={handleSubmit}>
        <h2>Welcome back</h2>
        <p className="lead">Log in with your GUC email and password.</p>

        <div className="field">
          <label htmlFor="login-email">GUC email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            placeholder="name@student.guc.edu.eg"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="login-password">Password</label>
          <div className="pw-wrap">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="pw-toggle"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <button type="submit" disabled={loading}>{loading ? 'Logging in...' : 'Log in'}</button>

        <div className="auth-foot">
          <Link to="/forgot-password">Forgot your password?</Link>
        </div>
        <p className="auth-legal">German University in Cairo</p>
      </form>
    </AuthShell>
  );
}
