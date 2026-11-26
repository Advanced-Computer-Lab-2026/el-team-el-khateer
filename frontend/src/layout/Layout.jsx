import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { navItems } from '../nav/navItems';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  // studentTypes only filters students; other roles (advisor, coordinator, administrator) always keep their items.
  const items = navItems.filter(
    (i) =>
      !i.hidden &&
      i.roles.includes(user.role) &&
      (!i.studentTypes || user.role !== 'student' || i.studentTypes.includes(user.studentType))
  );

  return (
    <div className="app-shell">
      <nav className="sidebar">
        <h3>GUC Advising</h3>
        {items.map((i) => (
          <NavLink key={i.path} to={i.path}>{i.label}</NavLink>
        ))}
      </nav>
      <div className="main">
        <div className="topbar">
          <span>{user.fullName} ({user.role})</span>
          <button onClick={async () => { await logout(); navigate('/login'); }}>Log out</button>
        </div>
        <Outlet />
      </div>
    </div>
  );
}