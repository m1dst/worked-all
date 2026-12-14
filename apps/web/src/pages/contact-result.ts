/**
 * One contact's result on "Your contacts", short (owner, 2026-12-14: one line per table, mostly
 * "outside March…", was too verbose): its points on the main table it counts on, a ✓ or a ✗ with
 * one reason, and the detail behind "How?", each distinct line once with the tables it applies to.
 */
export interface Explanation {
  board: string;
  outcome: 'counted' | 'not-counted';
  code: string;
  message: string;
  credit?: { label: string; points: number; letters?: { times: number; bonus?: string } };
  supersededBy?: { call: string; qsoAt: number };
}

export interface ContactResult {
  counted: boolean;
  /** Points on the first table it counts on, in the contest's order; null when it counts nowhere. */
  points: number | null;
  /** Why it doesn't count (null when it does). */
  reason: string | null;
  /** The detail: each distinct line once, named with its tables when the entrant is on more than one. */
  lines: string[];
  /**
   * A letter-scored contact (owner, 2026-12-14): shown as tiles with its bonus badge instead of the
   * letter sum, so its counted lines leave `lines`.
   */
  letters: { times: number; bonus?: string } | null;
}

/**
 * One explanation in words. A counted line drops its label when the label is the contact itself
 * (it starts with the worked callsign, as in a contest counted once per contact): the row shows it.
 */
function text(e: Explanation, when: (at: number) => string, call: string): string {
  if (e.code === 'ALREADY_CREDITED' && e.supersededBy) return `Already counted with ${e.supersededBy.call} on ${when(e.supersededBy.qsoAt)}.`;
  if (e.outcome === 'counted') {
    const label = e.credit?.label;
    const rest =
      label && label.startsWith(call) && e.message.startsWith(`Counts: ${label}, `)
        ? e.message.slice(`Counts: ${label}, `.length)
        : e.message.replace(/^Counts: /, '');
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return e.message.replace(/^Already credited: /, '');
}

export function contactResult(explanations: Explanation[], boards: { id: string; title: string }[], when: (at: number) => string, call: string): ContactResult {
  const order = (id: string) => {
    const i = boards.findIndex((b) => b.id === id);
    return i < 0 ? boards.length : i;
  };
  const sorted = [...explanations].sort((a, b) => order(a.board) - order(b.board));
  // A contact falls in one period, so "outside <another period>" says nothing once anything else is said.
  const useful = sorted.filter((e) => e.code !== 'OUTSIDE_PERIOD' || sorted.every((o) => o.code === 'OUTSIDE_PERIOD'));
  const shown = useful.some((e) => e.code !== 'OUTSIDE_PERIOD') ? useful : useful.slice(0, 1);
  const counted = shown.filter((e) => e.outcome === 'counted');
  const title = (id: string) => boards.find((b) => b.id === id)?.title ?? id;
  const grouped = new Map<string, string[]>();
  const letters = counted.find((e) => e.credit?.letters)?.credit?.letters ?? null;
  for (const e of shown) {
    if (letters && e.outcome === 'counted' && e.credit?.letters) continue;
    const t = (e.outcome === 'counted' ? 'Counted: ' : 'Not counted: ') + text(e, when, call);
    grouped.set(t, [...(grouped.get(t) ?? []), title(e.board)]);
  }
  const named = boards.length > 1;
  return {
    counted: counted.length > 0,
    points: counted[0]?.credit?.points ?? null,
    reason: counted.length ? null : shown[0] ? text(shown[0], when, call) : null,
    lines: [...grouped].map(([t, titles]) => (named ? `${titles.join(', ')}. ${t}` : t)),
    letters,
  };
}
