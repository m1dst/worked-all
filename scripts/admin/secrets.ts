/**
 * `contest secrets <id> [--verify] [--show] [--contacts [--scope <id>]]` (023 T035, ADR-0024;
 * contracts/http-ui-cli.md). For organisers: a contest's secret bonus fingerprints and reveal times;
 * with --show the stored rules, with --contacts every contact a secret bonus applied to, with
 * --verify a recomputation of every fingerprint. Read only; nothing secret is printed without
 * --show or --contacts, and nothing here is reachable over HTTP.
 */
import { enrichQso, letterValue, secretFingerprint, type SecretScope } from '@worked-all/rules-engine';
import { isScopeRevealed, loadSecretRows, scopesOf } from '../../apps/worker/src/contests/secrets.js';
import { getContest } from '../../apps/worker/src/contests/store.js';
import { utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { compiledFrom } from '../../apps/worker/src/scoring/contest-cache.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../../apps/worker/src/scoring/contacts.js';
import { parseArgs, refused, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

const USAGE = 'usage: contest secrets <contest> [--verify] [--show] [--contacts [--scope <id>]]';

export async function contestSecrets(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv, ['verify', 'show', 'contacts']);
  const [id] = a.positional;
  if (!id) throw new UsageError(USAGE);
  const loaded = await getContest(c.db, id);
  if (!loaded) return refused(`No contest ${id}.`);
  const { row, contest } = loaded;
  const sb = contest.secretBonuses;
  if (!sb) return refused(`${id} has no secret bonuses.`);
  const rows = await loadSecretRows(c.db, id);
  const stored = new Map(rows.map((r) => [r.scope, r]));
  const lines = [`${contest.title} (${id}): secret bonuses`];
  const json: Record<string, unknown> = { id, scopes: [] as unknown[] };
  let code: 0 | 1 = 0;
  if (!sb.commitments.length) lines.push("  The secret bonuses haven't been drawn yet (contest bonuses draw).");

  const title = (scope: string) => (scope === '*' ? 'whole contest' : (contest.period.segments?.find((s) => s.id === scope)?.title ?? scope));
  for (const commitment of sb.commitments) {
    const r = stored.get(commitment.scope);
    const revealed = isScopeRevealed(contest, commitment.scope, c.now);
    const at = Date.parse(contest.period.segments?.find((s) => s.id === commitment.scope)?.uploadsCloseAt ?? contest.period.uploadsCloseAt) / 1000;
    let matches: boolean | null = null;
    if (a.has('verify') && r)
      matches = (await secretFingerprint(id, { scope: commitment.scope, salt: r.salt, rules: scopesOf([r])[0]!.rules })) === commitment.fingerprint;
    if (a.has('verify') && (!r || matches === false)) code = 1;
    lines.push(
      `  ${title(commitment.scope)}: ${commitment.fingerprint}  ${r ? 'stored' : 'NOT STORED'}${matches === null ? '' : matches ? '  ✓ matches' : '  ✗ does NOT match'}  ${revealed ? 'revealed' : 'revealed when uploads close'} ${utcText(at)}`,
    );
    if (a.has('show') && r) for (const rule of scopesOf([r])[0]!.rules) lines.push(`      ×${rule.times} ${rule.label}: ${rule.description}`);
    (json.scopes as unknown[]).push({
      scope: commitment.scope,
      fingerprint: commitment.fingerprint,
      stored: !!r,
      revealed,
      ...(matches === null ? {} : { matches }),
      ...(a.has('show') && r ? { rules: scopesOf([r])[0]!.rules } : {}),
    });
  }

  if (a.has('contacts')) {
    const only = a.get('scope');
    const found = await bonusedContacts(c, id, row, contest, scopesOf(rows), only);
    lines.push('', found.length ? `Contacts a secret bonus applied to${only ? ` (${title(only)})` : ''}:` : 'No contact has earned a secret bonus yet.');
    for (const x of found)
      lines.push(`  ${title(x.scope)}  ${x.entrant.padEnd(10)} ${utcText(x.qsoAt)}  ${x.call.padEnd(10)} ${x.base} × ${x.times} = ${x.points}  ${x.label}`);
    json.contacts = found;
  }
  return { code, text: lines.join('\n'), json };
}

interface BonusedContact {
  scope: string;
  entrant: string;
  qsoAt: number;
  call: string;
  base: number;
  times: number;
  points: number;
  label: string;
}

/** Every stored credit a secret bonus applied to, with the rule recomputed from the merged contest. */
async function bonusedContacts(
  c: AdminContext,
  id: string,
  row: Parameters<typeof compiledFrom>[1],
  contest: Parameters<typeof compiledFrom>[2],
  scopes: SecretScope[],
  only: string | undefined,
): Promise<BonusedContact[]> {
  const sc = await compiledFrom(createD1RefStore(c.db), row, contest, c.now);
  const credits = (
    await c.db
      .prepare(
        `SELECT DISTINCT k.fingerprint, k.player_id, p.callsign FROM credits k JOIN players p ON p.id = k.player_id
          WHERE k.contest_id = ?1 AND k.multiplier_label LIKE '%ecret bonus ×%' ORDER BY k.qso_at, k.fingerprint`,
      )
      .bind(id)
      .all<{ fingerprint: string; player_id: number; callsign: string }>()
  ).results;
  const out: BonusedContact[] = [];
  for (const k of credits) {
    const contact = await c.db
      .prepare(`SELECT ${CONTACT_COLUMNS} FROM contacts c WHERE c.player_id = ?1 AND c.fingerprint = ?2`)
      .bind(k.player_id, k.fingerprint)
      .first<ContactRow>();
    if (!contact) continue;
    const eq = engineQsoOf(contact, id);
    const seg = sc.cc.segments.length ? sc.cc.segmentAt(eq.qso.qsoAt) : undefined;
    const rules = (seg && sc.cc.segmentRules[seg]) || sc.cc.rules;
    const p = rules.pointsOf(enrichQso(sc.cc, eq));
    if (!p.secretRef) continue;
    const [scope, index] = p.secretRef.split(',')[0]!.split('#');
    if (only && scope !== only) continue;
    const rule = scopes.find((s) => s.scope === scope)?.rules[Number(index)];
    const v = rules.points.value;
    const base = typeof v !== 'number' && v.fn === 'letterValues' ? letterValue(eq.qso.workedCallsign, v).total : p.points / (rule?.times ?? 1);
    out.push({
      scope: scope!,
      entrant: k.callsign,
      qsoAt: eq.qso.qsoAt,
      call: eq.qso.workedCallsign,
      base,
      times: rule?.times ?? 0,
      points: p.points,
      label: rule?.label ?? '?',
    });
  }
  return out;
}
