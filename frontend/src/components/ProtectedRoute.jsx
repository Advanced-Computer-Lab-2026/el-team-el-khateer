import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// <ProtectedRoute roles={['administrator']}> ... </ProtectedRoute>
// roles omitted = any logged-in user. 'student' covers both student types.
export default function ProtectedRoute({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}
