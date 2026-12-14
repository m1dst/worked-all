/**
 * 032 (contracts/cli.md): `npm run admin -- qrz status | qrz rotate-secret`.
 *
 * - `status` reads only, and names no member: links by where the key is kept and whether paused,
 *   kept keys overdue by more than 3 hours, the oldest due time, keys refused for over a week, and
 *   the last day's pulls.
 * - `rotate-secret` re-seals every kept key from QRZ_KEY_SECRET_OLD to QRZ_KEY_SECRET, 50 rows a
 *   batch. The secrets are the Worker's, so this command takes them from this shell's environment
 *   (or asks, hidden) and never prints them. A dry run unless --yes. It stops at the first key that
 *   opens with neither.
 */
import { openKey, sealKey } from '../../apps/worker/src/qrz/keys.js';
import { ok, parseArgs, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

const USAGE = 'usage: qrz status | qrz rotate-secret [--yes]';
const HOUR = 3_600;
const DAY = 86_400;
const BATCH = 50;
const iso = (t: number | null | undefined) => (t ? new Date(t * 1000).toISOString().replace('.000Z', 'Z') : null);

export async function qrzCommand(c: AdminContext, command: string | null, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  if (command === 'status') return status(c);
  if (command === 'rotate-secret') return rotate(c, a.has('yes'));
  throw new UsageError(USAGE);
}

async function status(c: AdminContext): Promise<CommandResult> {
  const now = c.now;
  const [byKind, due, pulls] = await c.db.batch<Record<string, unknown>>([
    c.db.prepare("SELECT storage, coalesce(paused, 'active') AS state, count(*) AS n FROM qrz_links GROUP BY storage, state ORDER BY storage, state"),
    c.db
      .prepare(
        `SELECT (SELECT count(*) FROM qrz_links WHERE storage = 'site' AND paused IS NULL AND next_due_at < ?1 - ${3 * HOUR}) AS overdue,
                (SELECT min(next_due_at) FROM qrz_links WHERE storage = 'site' AND paused IS NULL) AS oldest,
                (SELECT count(*) FROM qrz_links WHERE storage = 'site' AND paused = 'refused' AND paused_at < ?1 - ${7 * DAY}) AS refused`,
      )
      .bind(now),
    c.db
      .prepare(
        "SELECT json_extract(detail_json, '$.outcome') AS outcome, count(*) AS n FROM audit_log WHERE action = 'qrz.pull' AND at > ?1 GROUP BY outcome ORDER BY outcome",
      )
      .bind(now - DAY),
  ]);
  const links = (byKind!.results as { storage: string; state: string; n: number }[]).map((r) => ({ storage: r.storage, state: r.state, count: r.n }));
  const d = due!.results[0] as { overdue: number; oldest: number | null; refused: number };
  const pulled = (pulls!.results as { outcome: string | null; n: number }[]).map((r) => ({ outcome: r.outcome ?? 'unknown', count: r.n }));
  const json = {
    links,
    overdue: d.overdue,
    oldestDue: iso(d.oldest),
    refusedOverAWeek: d.refused,
    pullsLastDay: pulled,
  };
  const where = (s: string) => (s === 'site' ? 'kept on the site' : 'kept on devices');
  const lines = [
    links.length ? 'Linked logbooks:' : 'No QRZ logbooks are linked.',
    ...links.map((l) => `  ${l.count} ${where(l.storage)}${l.state === 'active' ? '' : `, paused (${l.state})`}`),
    `Kept keys over 3 hours overdue: ${d.overdue}`,
    `Oldest due: ${json.oldestDue ?? 'none'}`,
    `Refused by QRZ for over a week: ${d.refused}`,
    `Pulls in the last 24 hours: ${pulled.length ? pulled.map((p) => `${p.count} ${p.outcome}`).join(', ') : 'none'}`,
  ];
  return ok(lines.join('\n'), json);
}

async function secretOf(c: AdminContext, name: string): Promise<string | null> {
  const v = c.secret ? await c.secret(name) : null;
  return v && v.trim() ? v.trim() : null;
}

async function rotate(c: AdminContext, yes: boolean): Promise<CommandResult> {
  const current = await secretOf(c, 'QRZ_KEY_SECRET');
  const old = await secretOf(c, 'QRZ_KEY_SECRET_OLD');
  if (!current || !old)
    return {
      code: 1,
      text: 'Set QRZ_KEY_SECRET (the new secret) and QRZ_KEY_SECRET_OLD (the one keys are sealed with now) in this shell, then run this again. Neither is printed.',
      json: { error: 'secrets_missing' },
    };
  const now = { QRZ_KEY_SECRET: current };
  let after = 0;
  let resealed = 0;
  let already = 0;
  for (;;) {
    const rows = (
      await c.db
        .prepare("SELECT id, sealed_key FROM qrz_links WHERE storage = 'site' AND id > ?1 ORDER BY id LIMIT ?2")
        .bind(after, BATCH)
        .all<{ id: number; sealed_key: string }>()
    ).results;
    if (!rows.length) break;
    const writes: D1PreparedStatement[] = [];
    for (const r of rows) {
      after = r.id;
      try {
        await openKey(now, r);
        already++;
        continue;
      } catch {
        /* not sealed with the new secret yet */
      }
      let key: string;
      try {
        key = await openKey(now, r, old);
      } catch {
        if (yes && writes.length) await c.db.batch(writes);
        const done = yes ? resealed + writes.length : 0;
        return {
          code: 1,
          text: `Link ${r.id}'s key opens with neither secret, so the rotation stopped there${yes ? ` after re-sealing ${done}` : ''}. Check both secrets; nothing else was changed.`,
          json: { error: 'unopenable', link: r.id, resealed: done },
        };
      }
      if (yes)
        writes.push(
          c.db.prepare('UPDATE qrz_links SET sealed_key = ?2, seal_version = seal_version + 1 WHERE id = ?1').bind(r.id, await sealKey(now, r.id, key)),
        );
      else resealed++;
    }
    if (yes && writes.length) {
      await c.db.batch(writes);
      resealed += writes.length;
      c.progress?.(`Re-sealed ${resealed}…`);
    }
  }
  if (!yes)
    return ok(`Dry run: ${resealed} kept key${resealed === 1 ? '' : 's'} would be re-sealed (${already} already are). Run again with --yes to do it.`, {
      dryRun: true,
      resealed,
      already,
    });
  await c.db
    .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'qrz.rotate', 'qrz', NULL, ?3)")
    .bind(c.now, c.actor, JSON.stringify({ resealed, already }))
    .run();
  return ok(
    [
      `Re-sealed ${resealed} kept key${resealed === 1 ? '' : 's'} (${already} already were).`,
      'Now remove the old secret from the Worker: npx wrangler secret delete QRZ_KEY_SECRET_OLD',
    ].join('\n'),
    { resealed, already },
  );
}
