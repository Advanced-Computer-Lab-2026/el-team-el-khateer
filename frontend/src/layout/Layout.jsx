import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { navGroups, navItems, groupKeyFor } from '../nav/navItems';
import logo from '../assets/guc-logo.png';

// 24x24 stroke icons (Lucide style), keyed by a short name.
const ICONS = {
  user: <><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  userCheck: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="m16 11 2 2 4-4" /></>,
  userMinus: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 11h-6" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  book: <><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></>,
  swap: <><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></>,
  repeat: <><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>,
  sliders: <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />,
  wallet: <><rect x="2" y="6" width="20" height="14" rx="2" /><path d="M2 10h20M16 15h2" /></>,
  money: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  cap: <><path d="M22 10 12 5 2 10l10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" /></>,
  layout: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></>,
  layers: <><path d="m12 2 10 5-10 5L2 7z" /><path d="m2 17 10 5 10-5M2 12l10 5 10-5" /></>,
  clipboard: <><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></>,
  tasks: <path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8" />,
  sync: <><path d="M21 12a9 9 0 0 0-15-6.7L3 8" /><path d="M3 3v5h5" /><path d="M3 12a9 9 0 0 0 15 6.7l3-2.7" /><path d="M16 16h5v5" /></>,
  flag: <><path d="M4 22V3" /><path d="M4 4h13l-2 4 2 4H4" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  back: <path d="m15 18-6-6 6-6" />,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>,
  dot: <circle cx="12" cy="12" r="3" />,
};

// Which icon each menu entry gets, matched on the start of its path.
const ICON_BY_PATH = [
  ['/profile', 'user'], ['/notifications', 'bell'], ['/schedule-history', 'clock'], ['/schedule-builder', 'calendar'],
  ['/schedule', 'calendar'], ['/swaps', 'swap'], ['/advisors', 'userCheck'],
  ['/advising', 'userCheck'], ['/office-hours', 'clock'], ['/advising-overview', 'layers'],
  ['/wallet', 'wallet'], ['/academic-history', 'book'], ['/users', 'users'],
  ['/students', 'cap'], ['/advising-students', 'cap'], ['/templates', 'layout'], ['/terms', 'calendar'],
  ['/courses', 'book'], ['/offerings', 'layers'], ['/extra-hours-requests', 'clock'], ['/mandatory-removals', 'userMinus'],
  ['/slot-change-requests', 'repeat'], ['/slot-changes', 'repeat'], ['/financial-records', 'money'],
  ['/graduation-plans', 'flag'], ['/my-graduation-plan', 'flag'], ['/exit-exam-requests', 'userMinus'], ['/my-exit-exam', 'userMinus'],
  ['/preferences', 'sliders'], ['/transcript', 'file'], ['/swap-groups', 'swap'], ['/open-swaps', 'repeat'], ['/my-swaps', 'swap'],
  ['/my-extra-hours', 'clock'], ['/pending-work', 'tasks'], ['/calendar-sync', 'sync'],
];

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONS[name] || ICONS.dot}
    </svg>
  );
}

function iconFor(path) {
  const hit = ICON_BY_PATH.find(([prefix]) => path === prefix || path.startsWith(prefix + '/'));
  return hit ? hit[1] : 'dot';
}

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

const pathMatches = (pathname, itemPath) => pathname === itemPath || pathname.startsWith(itemPath + '/');

// Turns the visible menu items into sidebar sections: top-level links first, then labelled sections, then links
// pinned to the bottom. Every section keeps its label (even with one page) so it never reads as part of the one above.
function buildSections(items, role) {
  const links = [];
  const tail = [];
  const groups = [];
  const byKey = new Map();
  for (const item of items) {
    const key = groupKeyFor(item, role);
    if (!key || !navGroups[key]) { (item.last ? tail : links).push({ type: 'link', item }); continue; }
    if (!byKey.has(key)) {
      const section = { type: 'group', key, meta: navGroups[key], items: [] };
      byKey.set(key, section);
      groups.push(section);
    }
    byKey.get(key).items.push(item);
  }
  return [...links, ...groups, ...tail];
}

const ROLE_LABEL = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', administrator: 'Administrator' };

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);

  // close the mobile drawer after navigating, and on Escape
  useEffect(() => { setNavOpen(false); }, [location.pathname]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // studentTypes only filters students; other roles (advisor, coordinator, administrator) always keep their items.
  const visible = (i) => i.roles.includes(user.role) && (!i.studentTypes || user.role !== 'student' || i.studentTypes.includes(user.studentType));
  const items = navItems.filter((i) => !i.hidden && visible(i));
  const sections = buildSections(items, user.role);

  // Where am I? The page title and its sidebar section go in the breadcrumb.
  const current = navItems.find((i) => visible(i) && matchPath({ path: i.path, end: true }, location.pathname))
    || navItems.find((i) => visible(i) && pathMatches(location.pathname, i.path));
  const groupKey = current ? groupKeyFor(current, user.role) : null;
  const sectionLabel = groupKey && navGroups[groupKey] ? navGroups[groupKey].label : null;
  const isDetail = current && current.hidden && current.path.includes('/:');

  // Back is only for pages opened from a button inside another page (a row link, a "Calendar sync" button, ...), so
  // the user can return to where they were. Sidebar, brand, bell and profile-chip links carry state.nav and never show it.
  // A detail page opened directly (no history) falls back to its list page.
  const hasHistory = location.key !== 'default';
  const fromNav = Boolean(location.state && location.state.nav);
  const showBack = !fromNav && (hasHistory || Boolean(isDetail));
  const parentPath = (() => {
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts.length > 1) {
      const parent = '/' + parts.slice(0, -1).join('/');
      if (items.some((i) => i.path === parent)) return parent;
    }
    return '/profile';
  })();
  const goBack = () => (hasHistory ? navigate(-1) : navigate(parentPath, { state: { nav: true } }));
  const NAV = { nav: true };
  const roleText =
    user.role === 'student'
      ? user.studentType === 'advising' ? 'Advising student' : 'Student'
      : ROLE_LABEL[user.role] || user.role;

  return (
    <div className={`app-shell${navOpen ? ' nav-open' : ''}`}>
      <aside className="sidebar" id="main-nav" aria-label="Main navigation">
        <div className="flag-stripe" aria-hidden="true" />
        <Link to="/profile" state={NAV} className="brand" aria-label="GUC Academic Advising, home">
          <img src={logo} alt="German University in Cairo" width="62" height="28" />
          <span className="brand-sub">Academic<br />Advising</span>
        </Link>
        <nav className="nav-list" aria-label="Pages">
          {sections.map((sec) => {
            if (sec.type === 'link') {
              return (
                <NavLink key={sec.item.path} to={sec.item.path} state={NAV}>
                  <Icon name={iconFor(sec.item.path)} />
                  <span>{sec.item.label}</span>
                </NavLink>
              );
            }
            return (
              <div key={sec.key} role="group" aria-label={sec.meta.label} style={{ display: 'grid', gap: 1 }}>
                <div className="nav-label">{sec.meta.label}</div>
                {sec.items.map((i) => (
                  <NavLink key={i.path} to={i.path} state={NAV}>
                    <Icon name={iconFor(i.path)} />
                    <span>{i.label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />
      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-btn"
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="main-nav"
            onClick={() => setNavOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS.menu}</svg>
          </button>
          {showBack && (
            <button type="button" className="back-btn" onClick={goBack} aria-label="Go back" title="Back">
              <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS.back}</svg>
              Back
            </button>
          )}
          <nav className="crumbs" aria-label="Breadcrumb">
            {sectionLabel && <><span className="crumb-parent">{sectionLabel}</span><span className="crumb-sep" aria-hidden="true">/</span></>}
            {isDetail && parentLabel(location.pathname, items) && <><span className="crumb-parent">{parentLabel(location.pathname, items)}</span><span className="crumb-sep" aria-hidden="true">/</span></>}
            <span className="crumb-current" aria-current="page">{current ? current.label : 'GUC Advising'}</span>
          </nav>
          <div className="topbar-spacer" />
          <NavLink to="/notifications" state={NAV} className="icon-btn" aria-label="Notifications" title="Notifications">
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS.bell}</svg>
          </NavLink>
          <Link to="/profile" state={NAV} className="topbar-user" title="My profile">
            <span className="avatar" aria-hidden="true">{initials(user.fullName)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="user-name">{user.fullName}</div>
              <span className="role-chip">{roleText}</span>
            </div>
          </Link>
          <button
            type="button"
            className="icon-btn"
            aria-label="Log out"
            title="Log out"
            onClick={async () => { await logout(); navigate('/login'); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS.logout}</svg>
          </button>
        </header>
        <main className="page">
          <div className="page-surface">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

// "Students" for /students/123: the label of the list page a detail page belongs to.
function parentLabel(pathname, items) {
  const parts = pathname.split('/').filter(Boolean);
  const parent = '/' + parts.slice(0, -1).join('/');
  const hit = items.find((i) => i.path === parent);
  return hit ? hit.label : null;
}
