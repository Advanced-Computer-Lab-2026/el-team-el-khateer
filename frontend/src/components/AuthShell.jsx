import BrandMark from './BrandMark';

// Shared by the login and reset-password pages: just the form, centred on the page.
export default function AuthShell({ children }) {
  return (
    <div className="auth">
      <div className="auth-bg" aria-hidden="true">
        <i className="lime" style={{ top: 72, left: 96 }} />
        <i className="dark tall" style={{ top: 216, left: 288 }} />
        <i className="ivory wide" style={{ bottom: 72, left: 48 }} />
        <i className="lime tall" style={{ bottom: 144, left: 384 }} />
        <i className="dark" style={{ top: 72, right: 192 }} />
        <i className="ivory tall" style={{ top: 288, right: 96 }} />
        <i className="lime wide" style={{ bottom: 72, right: 240 }} />
        <i className="dark" style={{ bottom: 216, right: 48 }} />
      </div>
      <div className="auth-center">
        <div className="auth-logo">
          <BrandMark size={44} />
          <span>Academic Advising</span>
        </div>
        {children}
      </div>
    </div>
  );
}
