import logo from '../assets/guc-logo.png';

// Two-panel layout shared by the login and reset-password pages: brand panel on the left
// (hidden points on small screens), the form card on the right.
export default function AuthShell({ children }) {
  return (
    <div className="auth">
      <section className="auth-brand" aria-label="About the system">
        <div className="flag-stripe" aria-hidden="true" />
        <img src={logo} alt="German University in Cairo" width="340" height="151" />
        <h1>Academic Advising System</h1>
        <p>Schedules, swaps, requests and graduation plans for every student, advisor and coordinator at the GUC.</p>
        <ul className="auth-points">
          <li>View and download your weekly schedule</li>
          <li>Request slot changes and extra hours</li>
          <li>Follow every request from submission to decision</li>
        </ul>
      </section>
      <section className="auth-panel">{children}</section>
    </div>
  );
}
