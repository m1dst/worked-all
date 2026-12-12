/**
 * `admin status` (008 research R3): the report itself lives in the worker
 * (apps/worker/src/organisers/attention.ts, 024) so the site's organiser page uses the same one;
 * this file keeps the text output and the launch check's reads.
 */
import { plural, type StatusReport } from '../../apps/worker/src/organisers/attention.js';

export * from '../../apps/worker/src/organisers/attention.js';

export function statusText(r: StatusReport, database: string): string {
  const lines = [`Worked All status: ${database}, ${r.allowance.day}`, '', 'Contests:'];
  if (r.contests.length === 0) lines.push('  none registered');
  for (const c of r.contests) {
    lines.push(
      `  ${c.id.padEnd(16)} ${c.status.padEnd(9)} ${c.next ? `${c.next.overdue ? 'overdue: ' : 'next: '}${c.next.to} ${c.next.dueAt}` : c.status === 'judging' ? 'next: finalise when ready (results status)' : ''}`.trimEnd(),
    );
    // 023: secret bonuses, one line per period: stored, matching, and when revealed. Never the rules.
    for (const s of c.secretBonuses ?? [])
      lines.push(`    secret bonuses ${s.scope.padEnd(8)} stored ${s.stored ? '✓' : '✗'}  fingerprint ${s.matches ? '✓' : '✗'}  revealed ${s.revealsAt}`);
  }
  const a = r.allowance;
  lines.push(
    '',
    `Re-scoring: ${plural(r.rescoring.requests, 'request')} and ${plural(r.rescoring.jobs, 'job')} pending`,
    `Today's writes: ${a.rowsWritten.toLocaleString('en-GB')} of ${a.limit.toLocaleString('en-GB')} rows; uploads ${a.uploadsPaused ? 'PAUSED' : `open (pause at ${a.uploadsPausedAt.toLocaleString('en-GB')})`}`,
    `Country file: ${r.countryFile.version ? `${r.countryFile.version}, ${r.countryFile.ageDays} days old` : 'none'}${r.countryFile.staged ? `; update ${r.countryFile.staged.marker} staged` : ''}`,
    `Members sync: ${r.members.lastRun ? `${r.members.lastRun.list} ${r.members.lastRun.status}${r.members.lastRun.finishedAt ? ` ${r.members.lastRun.finishedAt}` : ''}` : 'never run'}${r.members.held ? `; ${r.members.held} held` : ''}`,
    `Alias requests waiting: ${r.aliasRequests}`,
    `Photos waiting for approval: ${r.avatarsWaiting}`,
    `Recovery codes issued, not yet used: ${r.recoveryCodesOutstanding}`,
    `Last backup: ${r.lastBackup ? `${r.lastBackup.createdAt} (${r.lastBackup.ageDays} days ago), ${r.lastBackup.file}` : 'none'}`,
    `Scheduled jobs: ${r.scheduler.lastRunAt ? `last ran ${r.scheduler.lastRunAt}` : 'never run'}${
      r.jobs.some((j) => j.failing)
        ? `; failing: ${r.jobs
            .filter((j) => j.failing)
            .map((j) => `${j.job} (${j.failures})`)
            .join(', ')}`
        : ''
    }`,
  );
  lines.push('', ...(r.needsAction.length ? r.needsAction.map((x) => `Action: ${x}`) : ['Nothing needs attention.']));
  return lines.join('\n');
}

/** 013 (launch check): entries open now on the members and invited lists. */
export async function listCounts(db: D1Database, now: number): Promise<{ members: number; invited: number; invitedGroups: string[] }> {
  const open = 'valid_from <= ?1 AND (valid_to IS NULL OR valid_to > ?1)';
  const [counts, groups] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT list, COUNT(*) AS n FROM list_periods WHERE ${open} AND list IN ('members', 'invited') GROUP BY list`).bind(now),
    db.prepare(`SELECT DISTINCT grp FROM list_periods WHERE ${open} AND list = 'invited' AND grp <> '' ORDER BY grp`).bind(now),
  ]);
  const of = (list: string) => Number((counts!.results as { list: string; n: number }[]).find((r) => r.list === list)?.n ?? 0);
  return { members: of('members'), invited: of('invited'), invitedGroups: (groups!.results as { grp: string }[]).map((r) => r.grp) };
}

/** 013 (launch check): the club's name and registration mode, or null when unset. */
export async function clubSettings(db: D1Database): Promise<{ clubName: string | null; registrationMode: string | null }> {
  const rows = (
    await db.prepare("SELECT key, value_json FROM settings WHERE key IN ('club.name', 'registration.mode')").all<{ key: string; value_json: string }>()
  ).results;
  const get = (k: string) => {
    const r = rows.find((x) => x.key === k);
    return r ? (JSON.parse(r.value_json) as string) : null;
  };
  return { clubName: get('club.name'), registrationMode: get('registration.mode') };
}
