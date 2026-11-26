import { useState } from 'react';

// Owner: M5 | Req 44 - search by student ID, student name or course code.
export default function ReviewSearch({ value, onApply }) {
  const [text, setText] = useState(value);

  function handleSubmit(e) {
    e.preventDefault();
    onApply({ search: text.trim() });
  }

  function handleClear() {
    setText('');
    onApply({ search: '' });
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginBottom: 12 }}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Student ID, student name or course code"
        aria-label="Search slot-change requests"
        style={{ width: 320 }}
      />{' '}
      <button type="submit">Search</button>{' '}
      {value && <button type="button" onClick={handleClear}>Clear</button>}
    </form>
  );
}