/**
 * 034 (research R5–R7, contracts/http.md): what a period table shows beside each score, and the
 * period's bonuses above it — with nothing about an unrevealed secret bonus while the contest runs
 * (023 FR-008). Pure: the views pass in the contest, its status and its public secrets.
 */
import { detailFor, periodBonuses, type Contest, type PeriodBonus, type PeriodDetail } from '@worked-all/rules-engine';
import type { PublicSecretScope } from '../contests/secrets.js';
import { latestCountryTable } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';
import { callsignFlag } from './countries.js';

export type BoardBonuses = { kind: 'none' } | { kind: 'listed'; items: PeriodBonus[] } | { kind: 'secret'; revealsAt: string };

/** A row's detail as the public sees it. */
export interface RowDetail {
  contacts: number;
  bonuses?: Record<string, number>;
  best?: { call: string; points: number; times?: number; label?: string; flag?: string };
}

/**
 * Owner, 2026-12-14: a best contact's worked callsign carries its flag too, from the newest country
 * file as in the Hall of Fame. Reads the country file only when some row has a best contact.
 */
export async function addBestFlags(store: RefStore | undefined, rows: readonly { detail?: RowDetail }[]): Promise<void> {
  if (!store || !rows.some((r) => r.detail?.best)) return;
  const table = await latestCountryTable(store);
  for (const r of rows) {
    const best = r.detail?.best;
    const flag = best ? callsignFlag(table, best.call) : null;
    if (best && flag) best.flag = flag;
  }
}

export interface PeriodView {
  bonuses: BoardBonuses;
  /** The sizes every row shows a count for (smallest first); empty when counts are hidden. */
  sizes: number[];
  /** True while an unrevealed secret bonus may apply in the period: no counts, sizes or names. */
  hidden: boolean;
  /** The period's name, left off the start of bonus names. */
  title: string;
  /** Revealed secret rules, to name a best contact's neutral "Secret bonus ×N" when only one fits. */
  revealed: { times: number; label: string }[];
}

/** The period view of a board, or null when its table carries no detail (FR-010). */
export function periodView(contest: Contest, boardId: string, status: string, secrets: readonly PublicSecretScope[] | null): PeriodView | null {
  const d = detailFor(contest, boardId);
  if (!d) return null;
  const seg = contest.period.segments!.find((s) => s.id === d.segmentId)!;
  const scopes = (secrets ?? []).filter((s) => s.scope === seg.id || s.scope === '*');
  const waiting = status === 'final' ? [] : scopes.filter((s) => !s.revealed);
  const revealed = scopes.flatMap((s) => s.revealed?.rules ?? []);
  if (waiting.length) {
    const revealsAt = waiting.map((s) => s.revealsAt).sort()[0]!;
    return { bonuses: { kind: 'secret', revealsAt }, sizes: [], hidden: true, title: seg.title, revealed: [] };
  }
  const items = periodBonuses(contest, seg.id, revealed);
  return {
    bonuses: items.length ? { kind: 'listed', items } : { kind: 'none' },
    sizes: [...new Set(items.map((b) => b.times))].sort((a, b) => a - b),
    hidden: false,
    title: seg.title,
    revealed: revealed.map((r) => ({ times: r.times, label: r.label })),
  };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SECRET = /^secret bonus ×(\d+)$/i;

/** A row's stored detail as the public may see it; undefined when none is stored. */
export function rowDetail(json: string | null | undefined, view: PeriodView): RowDetail | undefined {
  if (!json) return undefined;
  const d = JSON.parse(json) as PeriodDetail;
  if (view.hidden) return { contacts: d.contacts, ...(d.best ? { best: { call: d.best.call, points: d.best.points } } : {}) };
  const out: RowDetail = { contacts: d.contacts };
  if (view.bonuses.kind === 'listed') {
    const sizes = new Set([...view.sizes, ...Object.keys(d.bonuses).map(Number)]);
    out.bonuses = Object.fromEntries([...sizes].sort((a, b) => a - b).map((s) => [String(s), d.bonuses[String(s)] ?? 0]));
  }
  if (d.best) {
    const best: RowDetail['best'] = { call: d.best.call, points: d.best.points, times: d.best.times };
    if (d.best.times > 1 && d.best.label) best.label = nameOf(d.best.label, d.best.times, view);
    out.best = best;
  }
  return out;
}

function nameOf(label: string, times: number, view: PeriodView): string {
  // A neutral secret label is named by its revealed rule when only one rule of that size fits.
  if (SECRET.test(label)) {
    const fits = view.revealed.filter((r) => r.times === times);
    if (fits.length === 1) label = fits[0]!.label;
  }
  return label
    .split(' + ')
    .map((part) => part.replace(new RegExp(`^${escape(view.title)}\\s*:\\s*`, 'i'), '').trim())
    .join(' + ');
}
