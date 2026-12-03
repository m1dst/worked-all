/**
 * The rules document editor (010 research R3): a labelled textarea with a line-number gutter.
 * Tab inserts two spaces; Escape then Tab leaves the editor (keyboard users are never trapped).
 */
import { forwardRef, useRef, type KeyboardEvent } from 'react';

interface Props {
  value: string;
  onChange: (text: string) => void;
  describedBy?: string;
}

export const Editor = forwardRef<HTMLTextAreaElement, Props>(function Editor({ value, onChange, describedBy }, ref) {
  const escaped = useRef(false);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = value.split('\n').length;

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Escape') {
      escaped.current = true;
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !escaped.current) {
      e.preventDefault();
      const t = e.currentTarget;
      const { selectionStart: s, selectionEnd: end } = t;
      const next = `${t.value.slice(0, s)}  ${t.value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
      return;
    }
    escaped.current = false;
  }

  return (
    <div className="playground-editor">
      <div className="playground-editor__gutter" aria-hidden="true" ref={gutter}>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        id="playground-document"
        ref={ref}
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        wrap="off"
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
      />
    </div>
  );
});
