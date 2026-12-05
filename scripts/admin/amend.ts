/**
 * `contest amend <id> <file> --reason "…" [--now]` (008 research R6; FR-012–FR-015): validates the
 * amended rules against the contest's status, shows the changes, the rules-text differences and
 * the projected standings (a stored preview of each set of rules), asks for the contest id to be
 * typed, then applies it in one audited batch. `--now` runs the re-scoring jobs here at once.
 */
import { loadSecretRows } from '../../apps/worker/src/contests/secrets.js';
import { lineDiff, renderRules, rulesViewToMarkdown } from '@worked-all/rules-engine';
import { AmendError, applyAmendment, diffRules, summaryOf, validateAmendment } from '../../apps/worker/src/contests/amend.js';
import { getContest } from '../../apps/worker/src/contests/store.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { runEntrantJobs } from '../../apps/worker/src/results/adjust.js';
import { compiledFrom } from '../../apps/worker/src/scoring/contest-cache.js';
import { parseArgs, reasonOf, refused, UsageError, type CommandResult } from './args.js';
import { readRules, RulesUnavailable } from './contest.js';
import type { AdminContext } from './context.js';
import { preview, type Preview } from './preview.js';

/** 008's line diff, now shared with the playground (010 T002). */
export { lineDiff };

export interface Projection {
  boards: {
    id: string;
    title: string;
    changes: { callsign: string; before: { rank: number; total: number } | null; after: { rank: number; total: number } | null }[];
  }[];
  awards: { awardId: string; title: string; before: string; after: string }[];
}

const winnersText = (a: Preview['awards'][number] | undefined) =>
  a ? a.places.map((p) => `${p.place}. ${p.winners.map((w) => `${w.callsign} (${w.score})`).join(', ')}`).join('; ') || 'not awarded' : 'no award';

/** Current versus amended standings: every entrant whose rank or total moves, and award winners before and after. */
export function project(current: Preview, amended: Preview): Projection {
  const boards: Projection['boards'] = [];
  for (const b of amended.boards.filter((x) => !x.hidden)) {
    const was = new Map((current.boards.find((x) => x.id === b.id)?.rows ?? []).map((r) => [r.callsign, r]));
    const now = new Map(b.rows.map((r) => [r.callsign, r]));
    const changes: Projection['boards'][number]['changes'] = [];
    for (const call of [...new Set([...was.keys(), ...now.keys()])].sort()) {
      const x = was.get(call);
      const y = now.get(call);
      if (x && y && x.rank === y.rank && x.total === y.total) continue;
      changes.push({ callsign: call, before: x ? { rank: x.rank, total: x.total } : null, after: y ? { rank: y.rank, total: y.total } : null });
    }
    changes.sort((p, q) => (p.after?.rank ?? 1e9) - (q.after?.rank ?? 1e9) || p.callsign.localeCompare(q.callsign));
    boards.push({ id: b.id, title: b.title, changes });
  }
  for (const b of current.boards.filter((x) => !x.hidden && !amended.boards.some((y) => y.id === x.id)))
    boards.push({
      id: b.id,
      title: `${b.title} (removed)`,
      changes: b.rows.map((r) => ({ callsign: r.callsign, before: { rank: r.rank, total: r.total }, after: null })),
    });
  const ids = [...new Set([...current.awards.map((a) => a.awardId), ...amended.awards.map((a) => a.awardId)])];
  const awards = ids.map((id) => {
    const x = current.awards.find((a) => a.awardId === id);
    const y = amended.awards.find((a) => a.awardId === id);
    return { awardId: id, title: (y ?? x)!.title, before: winnersText(x), after: winnersText(y) };
  });
  return { boards, awards };
}

function projectionText(p: Projection): string[] {
  const lines: string[] = [];
  for (const b of p.boards) {
    if (!b.changes.length) {
      lines.push(`  ${b.title}: no change`);
      continue;
    }
    lines.push(`  ${b.title}:`);
    for (const c of b.changes)
      lines.push(
        `    ${c.callsign.padEnd(12)} ${c.before ? `#${c.before.rank} ${c.before.total}` : 'not ranked'} → ${c.after ? `#${c.after.rank} ${c.after.total}` : 'not ranked'}`,
      );
  }
  for (const a of p.awards) lines.push(`  ${a.title}: ${a.before === a.after ? `unchanged (${a.after})` : `${a.before} → ${a.after}`}`);
  return lines;
}

export async function contestAmend(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [id, file] = a.positional;
  if (!id || !file) throw new UsageError('usage: contest amend <contest> <rules.json> [--secrets <secrets.json>] --reason "…" [--now]');
  const reason = reasonOf(a);
  const loaded = await getContest(c.db, id);
  if (!loaded) return refused(`No contest ${id}.`);
  const r = await readRules(c, file);
  if (!r.ok) return r.result;
  const store = createD1RefStore(c.db);
  const frozenAt = (await store.getPolicy(id))?.frozenAt ?? null;
  // 023 (ADR-0024): new secret rules come in a secrets file; unchanged ones must already be stored.
  const secretsPath = a.get('secrets');
  let secretsDoc: unknown;
  if (secretsPath) {
    if (c.files && !(await c.files.isPrivate(secretsPath)))
      return refused(`${secretsPath} isn't in a folder git ignores; keep secrets files in data/private/contests/ so they're never committed.`);
    try {
      secretsDoc = JSON.parse(await c.readFile(secretsPath));
    } catch (e) {
      return refused(`Couldn't read ${secretsPath} as JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const stored = await loadSecretRows(c.db, id);
  const v = await validateAmendment(loaded.row, r.contest, c.now, frozenAt, { stored, ...(secretsPath ? { file: secretsDoc } : {}) });
  if (!v.ok) return refused(v.reason!);
  const next = v.contest!;
  const lines = diffRules(loaded.contest, next);

  // The rules text, before and after, with the same reference data.
  let textDiff: string[];
  let current: Preview;
  let amended: Preview;
  try {
    const sc = await compiledFrom(store, loaded.row, loaded.contest, c.now);
    current = await preview(c.db, loaded.contest, c.now, { stored: true });
    amended = await preview(c.db, next, c.now, { stored: true });
    const scNext = await compiledFrom(
      store,
      { ...loaded.row, rules_hash: v.toHash!, rules_json: JSON.stringify(next) },
      next,
      c.now,
      {
        country: amended.versions.country,
        lists: amended.versions.lists,
        at: c.now,
      },
      v.secrets,
    );
    const md = (cc: typeof sc.cc) =>
      rulesViewToMarkdown(renderRules(cc))
        .split('\n')
        .filter((l) => l.trim() !== '');
    textDiff = lineDiff(md(sc.cc), md(scNext.cc));
  } catch (e) {
    if (e instanceof RulesUnavailable) return refused(e.message);
    throw e;
  }
  const projection = project(current, amended);
  const summary = summaryOf(lines);
  const shown = [
    `Amending ${id} (${loaded.row.title}, ${loaded.row.status}) on ${c.database}:`,
    '',
    'Changes:',
    ...lines.map((l) => `  ${l}`),
    '',
    `Public changelog entry: "Rules amended: ${summary}"`,
    '',
    'Rules text:',
    ...(textDiff.length ? textDiff.slice(0, 80).map((l) => `  ${l}`) : ['  no change']),
    ...(textDiff.length > 80 ? [`  … and ${textDiff.length - 80} more lines`] : []),
    '',
    `Projected standings (${current.entrants} entrants' stored contacts, current rules → amended):`,
    ...projectionText(projection),
  ];
  const json = { contest: id, fromHash: v.fromHash, toHash: v.toHash, changes: lines, summary, rulesText: textDiff, projection };

  if (!a.has('yes')) {
    const typed = c.ask
      ? await c.ask([...shown, '', `Every entry will be re-scored under the amended rules. Type the contest id (${id}) to apply it:`].join('\n'))
      : '';
    if (typed.trim() !== id) return { code: 1, text: [...shown, '', 'Nothing was changed.'].join('\n'), json: { ...json, applied: false } };
  }
  let applied: Awaited<ReturnType<typeof applyAmendment>>;
  try {
    applied = await applyAmendment(c.db, store, {
      row: loaded.row,
      contest: next,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines,
      reason,
      actor: c.actor,
      now: c.now,
      ...(v.secrets ? { secrets: v.secrets } : {}),
    });
  } catch (e) {
    if (e instanceof AmendError) return refused(e.message);
    throw e;
  }
  const done = [`Amended ${id} (amendment ${applied.id}); ${applied.queued} entr${applied.queued === 1 ? 'y' : 'ies'} queued for re-scoring.`];
  if (a.has('now')) {
    const ids = (
      await c.db
        .prepare("SELECT player_id FROM scoring_jobs WHERE contest_id = ?1 AND status IN ('pending', 'running') ORDER BY player_id")
        .bind(id)
        .all<{ player_id: number }>()
    ).results;
    for (const [i, row] of ids.entries()) {
      await runEntrantJobs(c.db, store, id, row.player_id, c.now);
      c.progress?.(`Re-scored ${i + 1} of ${ids.length}`);
    }
    done.push('Re-scoring finished; the leaderboards show the amended rules.');
  } else done.push('The site re-scores them over the next few minutes (npm run admin -- status shows progress).');
  return { code: 0, text: [...shown, '', ...done].join('\n'), json: { ...json, applied: true, amendment: applied.id, queued: applied.queued } };
}
