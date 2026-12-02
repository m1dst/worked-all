/**
 * Mapping contacts to candidate credits for one contest (005 T013). The same function runs in the
 * upload batch, the scoring job, the CLI rebuild and (through the engine directly) the browser
 * preview, so every path produces the same candidates.
 */
import { enrichQso, mapQso, type CandidateCredit, type CompiledContest, type Contest, type EngineQso, type EntrantContext } from '@worked-all/rules-engine';

/**
 * Candidate credits for every board. `excluded` holds fingerprints a replace upload left out of
 * this contest; they produce nothing.
 */
export function mapForContest(cc: CompiledContest, contacts: Iterable<EngineQso>, entrant: EntrantContext, excluded?: ReadonlySet<string>): CandidateCredit[] {
  const out: CandidateCredit[] = [];
  for (const eq of contacts) {
    if (excluded?.has(eq.fingerprint)) continue;
    for (const c of mapQso(cc, enrichQso(cc, eq), entrant)) out.push(c);
  }
  return out;
}

export interface ContestWindow {
  start: number;
  end: number;
  bands: 'all' | ReadonlySet<string>;
  modes: 'all' | ReadonlySet<string>;
}

const toEpoch = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function union(base: 'all' | string[], overrides: ('all' | string[] | undefined)[]): 'all' | Set<string> {
  if (base === 'all' || overrides.includes('all')) return 'all';
  const s = new Set(base.map((x) => x.toUpperCase()));
  for (const o of overrides) if (o) for (const x of o) s.add(x.toUpperCase());
  return s;
}

/** The period, bands and modes a contact must fall in to possibly count (any board). */
export function windowOf(contest: Contest): ContestWindow {
  const boards = contest.leaderboards.map((b) => b.contacts);
  return {
    start: toEpoch(contest.period.start),
    end: toEpoch(contest.period.end),
    bands: union(
      contest.contacts.bands,
      boards.map((b) => b?.bands),
    ),
    modes: union(
      contest.contacts.modes,
      boards.map((b) => b?.modes),
    ),
  };
}

/** Whether a contact could count in a contest with this window (the "could count" send filter, FR-006). */
export function couldCount(w: ContestWindow, q: { qsoAt: number; band: string; mode: string }): boolean {
  if (q.qsoAt < w.start || q.qsoAt >= w.end) return false;
  if (w.bands !== 'all' && !w.bands.has(q.band.toUpperCase())) return false;
  if (w.modes !== 'all' && !w.modes.has(q.mode.toUpperCase())) return false;
  return true;
}
