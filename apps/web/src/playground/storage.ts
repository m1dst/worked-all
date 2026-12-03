/**
 * The one draft the playground keeps between visits (010 research R8; FR-013): the text and where
 * it started, in this browser only. Logs, supplied values and typed members are never stored.
 * Every access tolerates storage being unavailable (a private window, blocked storage).
 */

export type DraftSource = { kind: 'preset' | 'contest' | 'file' | 'link' | 'local' | 'blank'; id?: string; name?: string };

export interface StoredDraft {
  v: 1;
  text: string;
  source: DraftSource;
  savedAt: string;
}

const KEY = 'wa.playground.draft';

export function storageAvailable(): boolean {
  try {
    localStorage.getItem(KEY);
    return true;
  } catch {
    return false;
  }
}

export function saveDraft(d: { text: string; source: DraftSource }, now = new Date()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, text: d.text, source: d.source, savedAt: now.toISOString() } satisfies StoredDraft));
  } catch {
    /* storage unavailable: drafts aren't kept */
  }
}

export function loadDraft(): StoredDraft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<StoredDraft>;
    return d.v === 1 && typeof d.text === 'string' && d.source && typeof d.savedAt === 'string' ? (d as StoredDraft) : null;
  } catch {
    return null;
  }
}

export function discardDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to discard */
  }
}
