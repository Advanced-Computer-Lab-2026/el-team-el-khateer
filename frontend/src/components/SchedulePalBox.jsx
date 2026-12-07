import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

// Owner: M2 | SchedulePal (Sprint 3 extra feature, on the req 57 preferences page)
// The text bar: the student describes their week in their own words and SchedulePal proposes preferences.
// It never saves anything; the page shows the proposal and the student saves it.
//
// Usage: <SchedulePalBox disabled={false} onResult={(data) => ...} />
//   data = { proposed, unsupported, empty, originalText } from POST /api/schedulepal/parse

const MAX = 500;
const EXAMPLES = [
  'No 8am classes and Saturdays off',
  'Thursdays free, nothing after 2pm',
  'Mornings please, group 4 if possible',
];

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function SchedulePalBox({ disabled = false, onResult }) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  // The box grows with the text, up to a limit.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const canSend = text.trim().length > 0 && !loading && !disabled;

  async function send() {
    if (!canSend) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.post('/schedulepal/parse', { text });
      onResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function onKeyDown(e) {
    // Enter sends, Shift+Enter adds a new line.
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  function pickExample(ex) {
    setText(ex);
    setError('');
    inputRef.current?.focus();
  }

  return (
    <section className="sp" aria-label="Describe your preferences">
      <div className={`sp-bar${loading ? ' is-loading' : ''}${disabled ? ' is-disabled' : ''}`}>
        <textarea
          ref={inputRef}
          className="sp-input"
          rows={1}
          value={text}
          maxLength={MAX}
          disabled={disabled || loading}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
          onKeyDown={onKeyDown}
          placeholder={
            disabled
              ? 'The advising deadline has passed.'
              : 'Describe your ideal week… e.g. “no 8am classes, Saturdays off, group 4 if possible”'
          }
          aria-label="Describe your ideal week"
        />
        <button
          type="button"
          className="sp-send"
          onClick={send}
          disabled={!canSend}
          aria-label={loading ? 'Reading your preferences' : 'Understand my preferences'}
          title="Send (Enter)"
        >
          {loading ? <span className="sp-spinner" aria-hidden="true" /> : <SendIcon />}
        </button>
      </div>

      <div className="sp-under">
        {loading ? (
          <span className="sp-status" role="status">Reading your preferences…</span>
        ) : (
          <div className="sp-examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="sp-example" onClick={() => pickExample(ex)} disabled={disabled}>
                {ex}
              </button>
            ))}
          </div>
        )}
        <span className={`sp-count${text.length > MAX - 50 ? ' is-near' : ''}`}>
          {text.length}/{MAX}
        </span>
      </div>

      {error && (
        <p className="sp-error" role="alert">
          {error} You can still add your preferences manually below.
        </p>
      )}

      <p className="sp-privacy">
        Your text is read by an AI service to fill in your preferences. Nothing is saved until you click Save.
      </p>
    </section>
  );
}
