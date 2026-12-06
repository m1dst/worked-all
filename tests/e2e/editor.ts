/**
 * The rules editor in browser tests (024: CodeMirror 6). It's a labelled textbox, but not an
 * <input>: these read and set its whole text through the editor itself (`fill` and `inputValue`
 * are for form fields, and CodeMirror only draws the lines on screen).
 */
import type { Locator } from '@playwright/test';

interface View {
  state: { doc: { toString(): string; length: number }; selection: { main: { from: number; to: number } } };
  dispatch(tr: unknown): void;
}
type Host = HTMLElement & { waEditor?: View };

/** The editor's whole text. */
export function editorText(editor: Locator): Promise<string> {
  return editor.evaluate((el) => ((el.closest('.cm-editor') as Host).waEditor as View).state.doc.toString());
}

/** Replaces the editor's text, as pasting it would. */
export async function setEditorText(editor: Locator, text: string): Promise<void> {
  await editor.evaluate((el, t) => {
    const v = (el.closest('.cm-editor') as Host).waEditor as View;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
  }, text);
}

/** The selected text. */
export function editorSelection(editor: Locator): Promise<string> {
  return editor.evaluate((el) => {
    const v = (el.closest('.cm-editor') as Host).waEditor as View;
    const { from, to } = v.state.selection.main;
    return v.state.doc.toString().slice(from, to);
  });
}

/** Puts the cursor at `offset` and focuses the editor. */
export async function setEditorCursor(editor: Locator, offset: number): Promise<void> {
  await editor.evaluate((el, at) => {
    const v = (el.closest('.cm-editor') as Host).waEditor as View & { focus(): void };
    v.dispatch({ selection: { anchor: at } });
    v.focus();
  }, offset);
}
