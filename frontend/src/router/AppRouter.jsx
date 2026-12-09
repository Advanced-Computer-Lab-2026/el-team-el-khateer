// Owner: M1. Routes are generated from nav/navItems.js + the pages registry below.
// Teammates only edit THEIR page file in /pages - never this file.

import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import Layout from '../layout/Layout';
import { navItems, legacyRedirects } from '../nav/navItems';
import { useAuth } from '../context/AuthContext';
import Section from '../components/Section';
import SlotChangeRequests from '../pages/SlotChangeRequests';

import Login from '../pages/Login';
import ForgotPassword from '../pages/ForgotPassword';
import Profile from '../pages/Profile';
import Notifications from '../pages/Notifications';
import Schedule from '../pages/Schedule';
import RegisteredCourses from '../pages/RegisteredCourses';
import SwapGroups from '../pages/SwapGroups';
import MyAdvisor from '../pages/MyAdvisor';
import Preferences from '../pages/Preferences';
import Wallet from '../pages/Wallet';
import AcademicHistory from '../pages/AcademicHistory';
import Transcript from '../pages/Transcript';
import Students from '../pages/Students';
import AdvisingStudents from '../pages/AdvisingStudents';
import StudentDetails from '../pages/StudentDetails';
import Advisors from '../pages/Advisors';
import Templates from '../pages/Templates';
import Terms from '../pages/Terms';
import Courses from '../pages/Courses';
import Offerings from '../pages/Offerings';
import Users from '../pages/Users';

const pages = {
  Profile,
  Notifications,
  Schedule,
  RegisteredCourses,
  SwapGroups,
  MyAdvisor,
  Preferences,
  Wallet,
  AcademicHistory,
  Transcript,
  Students,
  AdvisingStudents,
  StudentDetails,
  Advisors,
  Templates,
  Terms,
  Courses,
  Offerings,
  Users,
};

// --- Sprint 2: auto-register every page file in /pages (use page: 'FileName' in navItems.js) ---
const pageModules = import.meta.glob('../pages/*.jsx', { eager: true });
for (const [file, mod] of Object.entries(pageModules)) {
  const name = file.split('/').pop().replace('.jsx', '');
  if (!pages[name]) pages[name] = mod.default;
}

export default function AppRouter() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            <Navigate to="/profile" replace state={{ nav: true }} />
          }
        />

        {legacyRedirects.map(([from, to]) => (
          <Route key={from} path={from} element={<Navigate to={to} replace />} />
        ))}

        {navItems.map((i) => {
          const Page = pages[i.page];

          return (
            <Route
              key={i.path}
              path={i.path}
              element={
                <ProtectedRoute roles={i.roles}>
                  {i.wrap ? (
                    <div className="sections">
                      <Section title={i.wrap}><Page /></Section>
                    </div>
                  ) : (
                    <Page />
                  )}
                </ProtectedRoute>
              }
            />
          );
        })}
      </Route>

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
  );
}