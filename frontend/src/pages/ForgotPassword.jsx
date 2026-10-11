import React, { useState } from 'react';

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
    <div style={{ maxWidth: '420px', margin: '60px auto', padding: '24px', border: '1px solid #e2e8f0', borderRadius: '10px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
      <h2 style={{ textAlign: 'center', marginBottom: '20px' }}>Reset Password</h2>

      {error && <div style={{ background: '#fed7d7', color: '#9b2c2c', padding: '10px', borderRadius: '6px', marginBottom: '15px' }}>{error}</div>}
      {message && <div style={{ background: '#c6f6d5', color: '#22543d', padding: '10px', borderRadius: '6px', marginBottom: '15px' }}>{message}</div>}

      {step === 1 && (
        <form onSubmit={handleRequestOtp}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>GUC Email</label>
          <input
            type="email"
            required
            placeholder="e.g. name@student.guc.edu.eg"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: '100%', padding: '10px', marginBottom: '15px', borderRadius: '6px', border: '1px solid #ccc' }}
          />
          <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: '#004085', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
            {loading ? 'Sending Code...' : 'Send OTP'}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={handleVerifyOtp}>
          <p style={{ marginBottom: '12px', fontSize: '14px' }}>Enter the 6-digit OTP code sent to <strong>{email}</strong></p>
          <input
            type="text"
            required
            maxLength={6}
            placeholder="6-digit OTP"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            style={{ width: '100%', padding: '10px', marginBottom: '15px', borderRadius: '6px', border: '1px solid #ccc', letterSpacing: '2px', textAlign: 'center' }}
          />
          <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: '#004085', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={handleResetPassword}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>New Password</label>
          <input
            type="password"
            required
            minLength={6}
            placeholder="Enter new password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            style={{ width: '100%', padding: '10px', marginBottom: '15px', borderRadius: '6px', border: '1px solid #ccc' }}
          />
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>Confirm New Password</label>
          <input
            type="password"
            required
            minLength={6}
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            style={{ width: '100%', padding: '10px', marginBottom: '15px', borderRadius: '6px', border: '1px solid #ccc' }}
          />
          <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: '#2b6cb0', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
            {loading ? 'Updating...' : 'Reset Password'}
          </button>
        </form>
      )}

      {step === 4 && (
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#2f855a', fontWeight: 'bold', marginBottom: '15px' }}>Password updated successfully!</p>
          <a href="/login" style={{ color: '#2b6cb0', textDecoration: 'none', fontWeight: 'bold' }}>Proceed to Login &rarr;</a>
        </div>
      )}
    </div>
  );
}

//not sure about this one