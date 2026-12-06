/**
 * Component tests (jsdom) can't type into CodeMirror, so test-setup.ts swaps the rules editor for
 * this textarea with the same props and handle. The browser tests drive the real editor.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { CodeEditorHandle, CodeEditorProps } from './CodeEditor.js';

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function TestEditor({ value, onChange, labelledBy, describedBy }, ref) {
  const t = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => t.current?.focus(),
    select(from, to) {
      t.current?.focus();
      t.current?.setSelectionRange(from, to);
    },
  }));
  return <textarea ref={t} aria-labelledby={labelledBy} aria-describedby={describedBy} value={value} onChange={(e) => onChange(e.target.value)} />;
});
