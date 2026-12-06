/** The validator's errors and warnings, each a button that moves the cursor to its place (010 contracts/ui.md). */
import type { Issue } from '@worked-all/rules-engine';
import { lineColumn, locate } from './locate.js';

export interface Located extends Issue {
  line: number | null;
  start: number | null;
  end: number | null;
}

export function locateIssues(text: string, issues: readonly Issue[]): Located[] {
  return issues.map((i) => {
    const r = locate(text, i.path);
    return { ...i, line: r ? lineColumn(text, r.start).line : null, start: r?.start ?? null, end: r?.end ?? null };
  });
}

/** The located issues as the editor's underlines (024: the rules editor). */
export function problemsOf(issues: readonly Located[]): { from: number; to: number; severity: 'error' | 'warning'; message: string }[] {
  return issues
    .filter((i) => i.start !== null)
    .map((i) => ({ from: i.start!, to: i.end ?? i.start!, severity: i.severity === 'error' ? ('error' as const) : ('warning' as const), message: i.message }));
}

export function Issues({ issues, onJump }: { issues: Located[]; onJump: (start: number, end: number) => void }) {
  if (!issues.length) return null;
  return (
    <ul className="playground-issues" aria-label="Problems in the document">
      {issues.map((i, n) => (
        <li key={n}>
          <button
            type="button"
            className="btn btn--small playground-issue"
            onClick={() => i.start !== null && onJump(i.start, i.end ?? i.start)}
            disabled={i.start === null}
          >
            <strong>{i.severity === 'error' ? 'Error' : 'Warning'}</strong>
            {` · ${i.line !== null ? `Line ${i.line}` : 'Location unknown'} · ${i.path} · ${i.message}`}
            {i.suggestion ? ` ${i.suggestion}` : ''}
          </button>
        </li>
      ))}
    </ul>
  );
}
