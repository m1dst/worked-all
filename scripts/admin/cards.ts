/**
 * `contest cards <id> [--callsign <CALL>] [--verify]` (011 US3, contracts/http-ui-cli.md): a Bingo
 * contest's fingerprint; after uploads close, its seed and the fingerprint check; a card as a grid;
 * and a check that every stored card is the one the seed and frozen members give. Read only.
 * Before uploads close the seed is never printed (SC-004).
 */
import { CARD_FREE } from '@worked-all/rules-engine';
import { getSeed, isRevealed, seedFingerprint, type SeedFacts } from '../../apps/worker/src/contests/seed.js';
import { getContest } from '../../apps/worker/src/contests/store.js';
import { drawCard } from '../../apps/worker/src/entries/card.js';
import { utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { ok, parseArgs, refused, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

/** A card as rows of fixed-width cells. */
export function cardGrid(targets: readonly string[], size: number): string[] {
  const cell = (t: string) => (t === CARD_FREE ? 'free' : t).padEnd(5);
  return Array.from(
    { length: size },
    (_, r) =>
      `  ${targets
        .slice(r * size, (r + 1) * size)
        .map(cell)
        .join(' ')
        .trimEnd()}`,
  );
}

export async function contestCards(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv, ['verify']);
  const [id] = a.positional;
  if (!id) throw new UsageError('usage: contest cards <contest> [--callsign <CALL>] [--verify]');
  const loaded = await getContest(c.db, id);
  if (!loaded) return refused(`No contest ${id}.`);
  const { row, contest } = loaded;
  if (!contest.bingo) return refused(`${id} isn't a Bingo contest, so it has no cards.`);
  if (row.status === 'draft') return refused(`${id} is a draft: its seed is created when it is published (contest publish ${id}).`);
  const s = await getSeed(c.db, id);
  if (!s) return refused(`${id} has no seed (BINGO_SEED_MISSING): register it again with --status ${row.status} to create one.`);
  const facts: SeedFacts = { seed: s.seed, members: JSON.parse(s.members) as string[] };
  const revealed = isRevealed(row.uploads_close_at, c.now);
  const lines = [`${contest.title} (${id}): Bingo cards`, `Fingerprint: ${s.fingerprint} (published ${utcText(s.created_at)})`];
  const json: Record<string, unknown> = { id, fingerprint: s.fingerprint, revealsAt: new Date(row.uploads_close_at * 1000).toISOString() };
  let code: 0 | 1 = 0;
  if (!revealed) lines.push(`The seed is revealed when uploads close: ${utcText(row.uploads_close_at)}.`);
  else {
    const matches = (await seedFingerprint(id, s.seed, facts.members)) === s.fingerprint;
    lines.push(
      `Seed: ${s.seed}`,
      matches ? '✓ fingerprint matches the seed and the frozen members' : '✗ the fingerprint does NOT match the seed and the frozen members',
    );
    Object.assign(json, { seed: s.seed, fingerprintMatches: matches });
    if (!matches) code = 1;
  }
  const call = a.get('callsign')?.trim().toUpperCase();
  if (call) {
    const targets = drawCard(contest, facts, call);
    lines.push('', `${call}'s card:`, ...cardGrid(targets, contest.bingo.size));
    json.card = { callsign: call, targets };
  }
  if (a.has('verify')) {
    const stored = (
      await c.db
        .prepare('SELECT callsign, targets FROM bingo_cards WHERE contest_id = ?1 ORDER BY callsign')
        .bind(id)
        .all<{ callsign: string; targets: string }>()
    ).results;
    const wrong = stored.filter((r) => JSON.stringify(drawCard(contest, facts, r.callsign)) !== r.targets).map((r) => r.callsign);
    lines.push(
      '',
      wrong.length
        ? `✗ ${wrong.length} of ${stored.length} stored cards don't match the seed: ${wrong.join(', ')}`
        : `✓ all ${stored.length} stored cards match the seed and the frozen members`,
    );
    json.verify = { stored: stored.length, mismatched: wrong };
    if (wrong.length) code = 1;
  }
  return code === 0 ? ok(lines.join('\n'), json) : { code, text: lines.join('\n'), json };
}
