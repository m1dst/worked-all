/**
 * 034 (contracts/cli.md): `results detail <contest>|--all [--apply --reason "…"]` — fills period
 * detail for contests scored before 034 (research R9, ADR-0033). A dry run unless --apply; it never
 * changes a total, rank, award, certificate or revision.
 */
import { applyDetailStmts, planDetail, type DetailPlan } from '../../apps/worker/src/results/detail.js';
import type { Args, CommandContext, CommandResult } from './commands.js';
import { ok, reasonOf, refused, UsageError } from './commands.js';

const DETAIL_USAGE = 'usage: results detail <contest>|--all [--apply --reason "<why>"]';

const line = (p: DetailPlan) =>
  `${p.contest}: ${p.scores.length} period score(s) to fill, ${p.resultRows.length} result row(s) to fill` +
  (p.revision !== null ? ` (revision ${p.revision})` : '') +
  '; totals, places, awards and certificates unchanged';

export async function detailCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const all = a.flags.get('all') === 'true';
  const one = a.positional[1];
  if (all === !!one) throw new UsageError(DETAIL_USAGE);
  const apply = a.flags.get('apply') === 'true';
  const reason = apply ? reasonOf(a) : null;
  const ids = all ? (await c.db.prepare("SELECT id FROM contests WHERE status <> 'draft' ORDER BY id").all<{ id: string }>()).results.map((r) => r.id) : [one!];
  const plans: DetailPlan[] = [];
  for (const id of ids) {
    const plan = await planDetail(c.db, id);
    if (!plan) return refused(`No contest ${id}.`);
    plans.push(plan);
  }
  if (apply)
    for (const plan of plans) {
      const stmts = applyDetailStmts(c.db, plan, c.now);
      if (!stmts.length) continue;
      const audit = c.db
        .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(
          c.now,
          `organiser:${c.actor}`,
          'results.detail',
          plan.contest,
          reason,
          JSON.stringify({ scores: plan.scores.length, resultRows: plan.resultRows.length }),
        );
      const batch = [...stmts, audit];
      for (let i = 0; i < batch.length; i += 100) await c.db.batch(batch.slice(i, i + 100));
    }
  const text = [...plans.map(line), apply ? 'Applied.' : 'Dry run: nothing was written. Add --apply --reason "<why>" to fill them.'].join('\n');
  return ok(text, {
    applied: apply,
    contests: plans.map((p) => ({ contest: p.contest, revision: p.revision, scores: p.scores.length, resultRows: p.resultRows.length })),
  });
}
