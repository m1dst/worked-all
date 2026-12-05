/**
 * 023 (ADR-0024, FR-016): reading a secrets file for an admin command. It must sit where git can't
 * commit it, parse, and match the contest's commitments. Problems are reported by code and period,
 * never with a rule's text.
 */
import { checkSecrets, secretFingerprint, type Contest, type SecretScope, type SecretsFile } from '@worked-all/rules-engine';
import { refused, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

export type SecretScopes = (SecretScope & { fingerprint: string })[];

export async function readSecretsFile(
  c: AdminContext,
  path: string,
  contest: Contest,
): Promise<{ ok: true; scopes: SecretScopes; warnings: string[] } | { ok: false; result: CommandResult }> {
  if (c.files && !(await c.files.isPrivate(path)))
    return { ok: false, result: refused(`${path} isn't in a folder git ignores; keep secrets files in data/private/contests/ so they're never committed.`) };
  let doc: unknown;
  try {
    doc = JSON.parse(await c.readFile(path));
  } catch (e) {
    return { ok: false, result: refused(`Couldn't read ${path} as JSON: ${e instanceof Error ? e.message : String(e)}`) };
  }
  const problems = await checkSecrets(contest, doc);
  const errors = problems.filter((p) => p.severity === 'error');
  const line = (p: (typeof problems)[number]) => `  ${p.code}${p.scope ? ` (${p.scope})` : ''}: ${p.message}`;
  if (errors.length)
    return {
      ok: false,
      result: refused([`${path} doesn't match ${contest.id}:`, ...errors.map(line)].join('\n'), { errors: errors.map(({ code, scope }) => ({ code, scope })) }),
    };
  const f = doc as SecretsFile;
  const scopes = await Promise.all(f.scopes.map(async (s) => ({ ...s, fingerprint: await secretFingerprint(f.contest, s) })));
  return { ok: true, scopes, warnings: problems.filter((p) => p.severity === 'warning').map((p) => `warning${line(p)}`) };
}
