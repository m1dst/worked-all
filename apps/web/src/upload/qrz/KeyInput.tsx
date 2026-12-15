/** 032: a logbook key field with Show and Hide (contracts/ui.md). */
import { useState } from 'react';

export function KeyInput({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p id={`${id}-hint`} className="field__hint">
          {hint}
        </p>
      )}
      <div className="row key-input">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="btn" aria-pressed={shown} onClick={() => setShown((s) => !s)}>
          {shown ? 'Hide key' : 'Show key'}
        </button>
      </div>
    </div>
  );
}
