import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { box } from './styles';

// Owner: M9. A popup over the page. Closes on Escape, a click outside it, or the × button.
export default function Modal({ title, onClose, width = 420, children, footer }) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: 10, background: 'rgba(38, 33, 29, 0.5)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ ...box, width: '100%', maxWidth: width, maxHeight: 'calc(100vh - 32px)', overflow: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <h3 id={titleId} style={{ margin: '0 0 12px' }}>{title}</h3>
          <button onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
        {footer && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}