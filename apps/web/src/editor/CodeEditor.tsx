/**
 * The rules editor (CodeMirror 6): JSON with colours, line numbers, bracket matching and folding,
 * problems underlined where they are, and completions and hover help from the site's schema.
 *
 * Accessibility: the editable area is a labelled, multi-line textbox. Tab indents; press Escape,
 * then Tab, to move on (CodeMirror's tab-focus mode), so keyboard users are never trapped.
 * CSP: CodeMirror adds its CSS at run time. The site's `style-src 'self'` refuses <style> tags, so
 * `adoptStyles` makes its style library use a constructed stylesheet (adoptedStyleSheets) on the
 * page instead, which the policy allows. Colours come from the theme's tokens in styles.css.
 *
 * Component tests swap this for a plain textarea (test-setup.ts); the browser tests drive the real one.
 */
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorSelection, EditorState } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleModule } from 'style-mod';
import { loadSchema, schemaCompletions, schemaHover, type SchemaNode } from './schema-hints.js';

export interface EditorProblem {
  from: number;
  to: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface CodeEditorProps {
  value: string;
  onChange: (text: string) => void;
  /** The id of the visible label (the editable area is labelled by it). */
  labelledBy: string;
  describedBy?: string;
  /** Problems to underline (character offsets in `value`). */
  problems?: readonly EditorProblem[];
  /** Completions and hover help from the contest schema (default true). */
  schemaHints?: boolean;
}

export interface CodeEditorHandle {
  focus(): void;
  /** Selects `from`–`to`, scrolls it into view and focuses the editor. */
  select(from: number, to: number): void;
}

const highlight = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--wa-code-key)' },
  { tag: tags.string, color: 'var(--wa-code-string)' },
  { tag: tags.number, color: 'var(--wa-code-number)' },
  { tag: [tags.bool, tags.null], color: 'var(--wa-code-keyword)' },
]);

/**
 * style-mod (CodeMirror's CSS) uses a constructed stylesheet only for a root without a <head> (a
 * shadow root), and a <style> tag otherwise, which the CSP refuses. Creating its style set for the
 * page once, with `head` briefly hidden, makes every later mount use the constructed sheet.
 */
let adopted = false;
function adoptStyles(): void {
  if (adopted || typeof document === 'undefined' || !('adoptedStyleSheets' in document) || typeof CSSStyleSheet === 'undefined') return;
  adopted = true;
  try {
    Object.defineProperty(document, 'head', { configurable: true, get: () => null });
    StyleModule.mount(document, new StyleModule({}));
  } finally {
    delete (document as { head?: unknown }).head;
  }
}

/** The view, for the browser tests' helpers (tests/e2e/editor.ts). */
interface WithView extends HTMLElement {
  waEditor?: EditorView;
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  { value, onChange, labelledBy, describedBy, problems, schemaHints = true },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;
  const schema = useRef<SchemaNode | null>(null);

  useEffect(() => {
    adoptStyles();
    if (schemaHints) void loadSchema().then((s) => (schema.current = s));
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          foldGutter(),
          lintGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          json(),
          syntaxHighlighting(highlight),
          EditorState.tabSize.of(2),
          // Long lines wrap: nothing scrolls sideways, on a phone or at 320 px (WCAG 1.4.10).
          EditorView.lineWrapping,
          ...(schemaHints ? [autocompletion({ override: [schemaCompletions(() => schema.current)] }), schemaHover(() => schema.current)] : []),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab]),
          EditorView.contentAttributes.of({
            'aria-labelledby': labelledBy,
            ...(describedBy ? { 'aria-describedby': describedBy } : {}),
            // Already focusable (contenteditable); saying so lets checkers see the scroller holds a tab stop.
            tabindex: '0',
            spellcheck: 'false',
            autocorrect: 'off',
            autocapitalize: 'off',
            // Grammar extensions ignore spellcheck=false; these are their own opt-outs.
            'data-gramm': 'false',
            'data-enable-grammarly': 'false',
            'data-lt-active': 'false',
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changed.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    (v.dom as WithView).waEditor = v;
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is made once; `value` and `problems` are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new value from outside (a file opened, a preset loaded) replaces the document.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const len = v.state.doc.length;
    const diagnostics: Diagnostic[] = (problems ?? [])
      .filter((p) => p.from <= len)
      .map((p) => ({ from: p.from, to: Math.min(Math.max(p.to, p.from), len), severity: p.severity, message: p.message }));
    v.dispatch(setDiagnostics(v.state, diagnostics));
  }, [problems]);

  useImperativeHandle(ref, () => ({
    focus: () => view.current?.focus(),
    select(from, to) {
      const v = view.current;
      if (!v) return;
      const len = v.state.doc.length;
      v.dispatch({ selection: EditorSelection.single(Math.min(from, len), Math.min(to, len)), scrollIntoView: true });
      v.focus();
    },
  }));

  return <div ref={host} className="code-editor" />;
});
