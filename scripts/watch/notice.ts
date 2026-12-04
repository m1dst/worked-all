/**
 * 015 (research R4; contracts/notice.md): what to do with the season watch's notice issue, decided
 * from the open notice (if any) and today's actions. Pure.
 *
 * GitHub alerts on a new issue or comment, not on a body edit. So a new code alerts (open or
 * comment), while fewer or the same codes only edit the body, and none left closes it.
 */
import type { StatusAction } from '../admin/status.js';

export const NOTICE_MARKER = '<!-- worked-all-watch:notice -->';
const CODES = /^<!-- codes: ([^>]*) -->$/m;

export interface OpenNotice {
  number: number;
  body: string;
}

export type NoticePlan = { kind: 'none' } | { kind: 'open' } | { kind: 'comment'; added: StatusAction[] } | { kind: 'edit' } | { kind: 'close' };

/** The notice's first two lines: the marker that finds it, and the codes it was last sent with. */
export function writeMarkers(codes: readonly string[]): string {
  return `${NOTICE_MARKER}\n<!-- codes: ${[...codes].sort().join(',')} -->`;
}

export function readCodes(body: string): string[] {
  const m = CODES.exec(body);
  return m ? m[1]!.split(',').filter(Boolean) : [];
}

/** `body` is the notice as it would be written now (renderNotice). */
export function planNotice(open: OpenNotice | null, actions: readonly StatusAction[], body: string): NoticePlan {
  if (!open) return actions.length ? { kind: 'open' } : { kind: 'none' };
  if (!actions.length) return { kind: 'close' };
  const sent = new Set(readCodes(open.body));
  const added = actions.filter((a) => !sent.has(a.code));
  if (added.length) return { kind: 'comment', added };
  return open.body === body ? { kind: 'none' } : { kind: 'edit' };
}
