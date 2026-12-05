/**
 * `contest bonuses pool | draw | redraw | seal | show` (023 T049, ADR-0025, contracts/http-ui-cli.md):
 * the organiser's secret-bonus tools. `draw` chooses each period's rules at random from the pool with
 * a seed, writes them with fresh salts to a private secrets file, and writes their fingerprints into
 * the contest file. Nothing secret is printed unless asked (--show), and the secrets file only ever
 * goes where git can't commit it.
 */
import {
  BONUS_POOL,
  BONUS_POOL_VERSION,
  coverage,
  drawBonuses,
  drawnScopes,
  DrawError,
  secretFingerprint,
  validateContest,
  validateSecretsFile,
  type Contest,
  type DrawSpecItem,
  type SecretScope,
  type SecretsFile,
} from '@worked-all/rules-engine';
import { getContest } from '../../apps/worker/src/contests/store.js';
import { ok, parseArgs, refused, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

const USAGE = `usage:
  contest bonuses pool [--json]
  contest bonuses draw <contest file> --spec 3x1,2x1 [--seed <text>] [--exclude <template or kind>,…] [--secrets <file>] [--show] [--dry-run] [--force]
  contest bonuses redraw <contest file> --secrets <file> --scope <period> [--seed <text>] [--show]
  contest bonuses seal <contest file> --secrets <file>
  contest bonuses show <contest file> --secrets <file>`;

const hex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
const pct = (x: number | null) =>
  x === null ? 'depends on activity' : x >= 0.01 ? `${(x * 100).toFixed(1)}% of the period` : `${(x * 100).toFixed(3)}% of the period`;

/** "3x1,2x1" → one ×3 and one ×2 per period. */
export function parseSpec(text: string | undefined): DrawSpecItem[] {
  if (!text) throw new UsageError('--spec is required, for example --spec 3x1,2x1 (one ×3 and one ×2 rule per period)');
  return text.split(',').map((part) => {
    const m = /^\s*(\d+)x(\d+)\s*$/.exec(part);
    if (!m) throw new UsageError(`--spec "${part}" isn't <times>x<count>, for example 3x1`);
    const times = Number(m[1]);
    const count = Number(m[2]);
    if (times < 2 || times > 10 || count < 1 || count > 10) throw new UsageError(`--spec "${part}": the multiplier must be 2 to 10 and the count 1 to 10`);
    return { times, count };
  });
}

async function readContest(
  c: AdminContext,
  file: string,
): Promise<{ ok: true; contest: Contest; doc: Record<string, unknown> } | { ok: false; result: CommandResult }> {
  let doc: unknown;
  try {
    doc = JSON.parse(await c.readFile(file));
  } catch (e) {
    return { ok: false, result: refused(`Couldn't read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`) };
  }
  const v = validateContest(doc);
  if (!v.ok)
    return {
      ok: false,
      result: refused([`${file} has errors (npm run admin -- contest check ${file}):`, ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n')),
    };
  if (!v.contest.secretBonuses)
    return {
      ok: false,
      result: refused(`${file} has no "secretBonuses"; add { "multipliers": [2, 3], "commitments": [] } first (or start from scrabble-template).`),
    };
  return { ok: true, contest: v.contest, doc: doc as Record<string, unknown> };
}

async function readSecrets(
  c: AdminContext,
  file: string,
  contest: Contest,
): Promise<{ ok: true; secrets: SecretsFile } | { ok: false; result: CommandResult }> {
  let doc: unknown;
  try {
    doc = JSON.parse(await c.readFile(file));
  } catch (e) {
    return { ok: false, result: refused(`Couldn't read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`) };
  }
  const v = validateSecretsFile(doc, contest);
  if (!v.ok) return { ok: false, result: refused([`${file} has errors:`, ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n')) };
  return { ok: true, secrets: v.file };
}

async function privateOrRefuse(c: AdminContext, path: string): Promise<CommandResult | null> {
  if (!c.files) throw new Error('this command needs file access');
  return (await c.files.isPrivate(path))
    ? null
    : refused(`${path} isn't in a folder git ignores; keep secrets files in data/private/contests/ so they're never committed.`);
}

/** Refuses once the contest is registered and past draft: its secrets then change only by `contest amend`. */
async function stillDraft(c: AdminContext, id: string): Promise<CommandResult | null> {
  const loaded = await getContest(c.db, id);
  return loaded && loaded.row.status !== 'draft'
    ? refused(
        `${id} is ${loaded.row.status}; its secret bonuses change only by an audited amendment (contest amend <id> <file> --secrets <file>), and only before their reveal.`,
      )
    : null;
}

/** Writes the secrets file and the contest file's commitments for `scopes`. */
async function writeBoth(
  c: AdminContext,
  file: string,
  doc: Record<string, unknown>,
  contest: Contest,
  secretsPath: string,
  secrets: SecretsFile,
): Promise<void> {
  const commitments = await Promise.all(secrets.scopes.map(async (s) => ({ scope: s.scope, fingerprint: await secretFingerprint(contest.id, s) })));
  const sb = (doc.secretBonuses ?? {}) as Record<string, unknown>;
  await c.files!.write(secretsPath, JSON.stringify(secrets, null, 2) + '\n');
  await c.files!.write(file, JSON.stringify({ ...doc, secretBonuses: { ...sb, commitments } }, null, 2) + '\n');
}

function summary(contest: Contest, scopes: readonly { scope: string; rules: readonly SecretScope['rules'][number][] }[], show: boolean): string[] {
  const title = (scope: string) => (scope === '*' ? 'Whole contest' : (contest.period.segments?.find((s) => s.id === scope)?.title ?? scope));
  return scopes.flatMap((s) =>
    s.rules.map((r) => {
      const cov = coverage(contest, s.scope, r.when);
      const kind = (r.template ?? 'hand-written').split(':')[0];
      return `  ${title(s.scope).padEnd(14)} ×${r.times}  ${kind!.padEnd(20)} ${pct(cov)}${show ? `  ${r.label}: ${r.description}` : ''}`;
    }),
  );
}

export async function contestBonuses(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const [sub, ...rest] = argv;
  const a = parseArgs(rest, ['show', 'dry-run', 'force', 'json']);
  switch (sub) {
    case 'pool': {
      // Coverage reads only the period: a 30-day month stands for a typical one.
      const sample = { period: { start: '2027-04-01T00:00:00Z', end: '2027-05-01T00:00:00Z', uploadsCloseAt: '2027-05-05T00:00:00Z' } } as Contest;
      const lines = [`Bonus rule pool, version ${BONUS_POOL_VERSION} (typical coverage over April 2027):`];
      const json = BONUS_POOL.map((t) => {
        const first = t.candidates[0]!;
        const cov = first.activityDependent ? null : coverage(sample, '*', first.when);
        lines.push('', `${t.kind} (${t.candidates.length} rules): ${t.summary}`, `  for example "${first.description}": ${pct(cov)}`);
        return {
          kind: t.kind,
          summary: t.summary,
          rules: t.candidates.length,
          example: first.description,
          templates: t.candidates.map((x) => x.template),
          coverage: cov,
        };
      });
      return ok(lines.join('\n'), json);
    }
    case 'draw': {
      const [file] = a.positional;
      if (!file) throw new UsageError(USAGE);
      const spec = parseSpec(a.get('spec'));
      const r = await readContest(c, file);
      if (!r.ok) return r.result;
      const draft = await stillDraft(c, r.contest.id);
      if (draft) return draft;
      const secretsPath = a.get('secrets') ?? `data/private/contests/${r.contest.id}.secrets.json`;
      const priv = await privateOrRefuse(c, secretsPath);
      if (priv) return priv;
      if (!a.has('dry-run') && c.files!.exists(secretsPath) && !a.has('force'))
        return refused(`${secretsPath} already exists; redraw one period (contest bonuses redraw), or draw again with --force to replace every period.`);
      const seed = a.get('seed') ?? hex(16);
      const exclude = (a.get('exclude') ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      let drawn;
      try {
        drawn = drawBonuses(r.contest, spec, seed, exclude.length ? { exclude } : {});
      } catch (e) {
        if (e instanceof DrawError) return refused(e.message);
        throw e;
      }
      const salts = Object.fromEntries(drawn.scopes.map((s) => [s.scope, hex(16)]));
      const secrets: SecretsFile = {
        format: 'worked-all/secret-bonuses@1',
        contest: r.contest.id,
        draw: { poolVersion: drawn.poolVersion, seed, spec, ...(exclude.length ? { exclude } : {}) },
        scopes: drawnScopes(drawn, salts),
      };
      const lines = [
        `${a.has('dry-run') ? 'Would draw' : 'Drew'} ${r.contest.id}'s secret bonuses (pool version ${drawn.poolVersion}, seed ${seed}):`,
        ...summary(r.contest, drawn.scopes, a.has('show')),
      ];
      if (a.has('dry-run')) return ok([...lines, '', 'Nothing was written (--dry-run).'].join('\n'), { seed, scopes: drawn.scopes.map((s) => s.scope) });
      await writeBoth(c, file, r.doc, r.contest, secretsPath, secrets);
      lines.push(
        '',
        `Wrote the rules to ${secretsPath} (private) and their fingerprints to ${file}.`,
        `Next: npm run admin -- contest draft ${file} --secrets ${secretsPath} --reason "…"`,
      );
      return ok(lines.join('\n'), { seed, secrets: secretsPath, scopes: drawn.scopes.map((s) => s.scope) });
    }
    case 'redraw': {
      const [file] = a.positional;
      const secretsPath = a.get('secrets');
      const scope = a.get('scope');
      if (!file || !secretsPath || !scope) throw new UsageError(USAGE);
      const r = await readContest(c, file);
      if (!r.ok) return r.result;
      const draft = await stillDraft(c, r.contest.id);
      if (draft) return draft;
      const priv = await privateOrRefuse(c, secretsPath);
      if (priv) return priv;
      const s = await readSecrets(c, secretsPath, r.contest);
      if (!s.ok) return s.result;
      if (!s.secrets.scopes.some((x) => x.scope === scope)) return refused(`${secretsPath} has no period "${scope}".`);
      // The draw's own spec, or (for a hand-written file) as many of each multiplier as the period has now.
      const now = s.secrets.scopes.find((x) => x.scope === scope)!.rules;
      const spec =
        s.secrets.draw?.spec ?? [...new Set(now.map((x) => x.times))].map((times) => ({ times, count: now.filter((y) => y.times === times).length }));
      const seed = a.get('seed') ?? hex(16);
      let drawn;
      try {
        drawn = drawBonuses(r.contest, spec, seed, {
          only: scope,
          keep: s.secrets.scopes,
          scopes: s.secrets.scopes.map((x) => x.scope),
          ...(s.secrets.draw?.exclude ? { exclude: s.secrets.draw.exclude } : {}),
        });
      } catch (e) {
        if (e instanceof DrawError) return refused(e.message);
        throw e;
      }
      const fresh = drawnScopes(drawn, { [scope]: hex(16) }).find((x) => x.scope === scope)!;
      const scopes: SecretScope[] = s.secrets.scopes.map((x) => (x.scope === scope ? fresh : x));
      await writeBoth(c, file, r.doc, r.contest, secretsPath, { ...s.secrets, scopes });
      return ok(
        [
          `Redrew ${scope} (seed ${seed}); the other periods are unchanged:`,
          ...summary(r.contest, [{ scope, rules: fresh.rules }], a.has('show')),
          '',
          `Updated ${secretsPath} and ${file}.`,
        ].join('\n'),
        { scope, seed },
      );
    }
    case 'seal': {
      const [file] = a.positional;
      const secretsPath = a.get('secrets');
      if (!file || !secretsPath) throw new UsageError(USAGE);
      const r = await readContest(c, file);
      if (!r.ok) return r.result;
      const draft = await stillDraft(c, r.contest.id);
      if (draft) return draft;
      const priv = await privateOrRefuse(c, secretsPath);
      if (priv) return priv;
      const s = await readSecrets(c, secretsPath, r.contest);
      if (!s.ok) return s.result;
      // A period without a valid salt (hand-written) gets a fresh one.
      const scopes = s.secrets.scopes.map((x) => (/^[0-9a-f]{32}$/.test(x.salt) ? x : { ...x, salt: hex(16) }));
      await writeBoth(c, file, r.doc, r.contest, secretsPath, { ...s.secrets, scopes });
      return ok(`Sealed ${scopes.length} period${scopes.length === 1 ? '' : 's'}: the fingerprints in ${file} now match ${secretsPath}.`, {
        scopes: scopes.map((x) => x.scope),
      });
    }
    case 'show': {
      const [file] = a.positional;
      const secretsPath = a.get('secrets');
      if (!file || !secretsPath) throw new UsageError(USAGE);
      const r = await readContest(c, file);
      if (!r.ok) return r.result;
      const s = await readSecrets(c, secretsPath, r.contest);
      if (!s.ok) return s.result;
      return ok([`${r.contest.id}'s secret bonuses (for organisers only):`, ...summary(r.contest, s.secrets.scopes, true)].join('\n'), s.secrets);
    }
    default:
      throw new UsageError(USAGE);
  }
}
