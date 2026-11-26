import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell from '../components/AuthShell';

export default function ForgotPassword() {
  const [step, setStep] = useState(1); // 1: Send OTP, 2: Verify OTP, 3: New Password, 4: Success
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Step 1: Request OTP
  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const res = await fetch('/api/password/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to request OTP');

      setMessage(data.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const res = await fetch('/api/password/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'OTP verification failed');

      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Reset Password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/password/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to reset password');

      setStep(4);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-card">
        <h2>Reset password</h2>
        <p className="lead">
          {step === 1 && 'We will email a one-time code to your GUC address.'}
          {step === 2 && 'Enter the code we sent you.'}
          {step === 3 && 'Choose a new password.'}
          {step === 4 && 'You are all set.'}
        </p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {message && <div className="alert alert-ok" role="status">{message}</div>}

        {step === 1 && (
          <form onSubmit={handleRequestOtp} style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <label htmlFor="fp-email">GUC email</label>
              <input
                id="fp-email"
                type="email"
                required
                autoComplete="username"
                placeholder="e.g. name@student.guc.edu.eg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" disabled={loading}>{loading ? 'Sending code...' : 'Send OTP'}</button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyOtp} style={{ display: 'grid', gap: 16 }}>
            <p style={{ margin: 0, fontSize: 14 }}>Enter the 6-digit OTP code sent to <strong>{email}</strong></p>
            <div className="field">
              <label htmlFor="fp-otp">One-time code</label>
              <input
                id="fp-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                placeholder="6-digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                style={{ letterSpacing: '0.4em', textAlign: 'center', fontSize: 18, fontWeight: 700 }}
              />
            </div>
            <button type="submit" disabled={loading}>{loading ? 'Verifying...' : 'Verify OTP'}</button>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleResetPassword} style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <label htmlFor="fp-new">New password</label>
              <input
                id="fp-new"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="fp-confirm">Confirm new password</label>
              <input
                id="fp-confirm"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Repeat the new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <button type="submit" disabled={loading}>{loading ? 'Updating...' : 'Reset Password'}</button>
          </form>
        )}

        {step === 4 && (
          <div style={{ textAlign: 'center', display: 'grid', gap: 12 }}>
            <p className="alert alert-ok" style={{ margin: 0, fontWeight: 600 }}>Password updated successfully!</p>
            <Link to="/login">Proceed to Login &rarr;</Link>
          </div>
        )}

        {step !== 4 && (
          <div className="auth-foot">
            <Link to="/login">&larr; Back to login</Link>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
