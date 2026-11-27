import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import Modal from './schedule/Modal';

// The app's own confirmation pop-up, used instead of the browser's window.confirm (which always shows
// "localhost:5173 says" or the site address as its title).
// Usage, inside an async function:
//   if (!(await confirmDialog('Delete this draft graduation plan?'))) return;
//   if (!(await confirmDialog('Process this schedule?', { title: 'Process schedule', confirmLabel: 'Process' }))) return;
// Resolves to true when the user confirms, false on Cancel, ×, Escape or a click outside.
function ConfirmBox({ title, message, confirmLabel, cancelLabel, onAnswer }) {
  const confirmRef = useRef(null);
  useEffect(() => {
    if (confirmRef.current) confirmRef.current.focus();
  }, []);

  return (
    <Modal
      title={title}
      onClose={() => onAnswer(false)}
      footer={
        <>
          <button type="button" onClick={() => onAnswer(false)}>{cancelLabel}</button>
          <button type="button" ref={confirmRef} onClick={() => onAnswer(true)}>{confirmLabel}</button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{message}</p>
    </Modal>
  );
}

export function confirmDialog(message, { title = 'Please confirm', confirmLabel = 'Confirm', cancelLabel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let answered = false;
    const onAnswer = (value) => {
      if (answered) return;
      answered = true;
      root.unmount();
      host.remove();
      resolve(value);
    };
    root.render(
      <ConfirmBox
        title={title}
        message={message}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        onAnswer={onAnswer}
      />
    );
  });
}

export default confirmDialog;
