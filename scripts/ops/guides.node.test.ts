/**
 * 009 T031: every `npm run <script> -- …` in docs/INSTALL.md and docs/CI.md names a script in
 * package.json, with options contracts/cli.md lists; and the install guide carries the release
 * notice while radio-kit is linked locally (FR-016a).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './product.js';
import { kitDependency } from './rules.js';

const read = (...p: string[]) => readFileSync(join(REPO_ROOT, ...p), 'utf8');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
// 009's commands, 013's (launch-check, rehearse, kit:switch) and 015's (watch).
const contract = [
  read('specs', '009-bootstrap-cicd', 'contracts', 'cli.md'),
  read('specs', '013-go-live-readiness', 'contracts', 'cli.md'),
  read('specs', '015-season-watch', 'contracts', 'watch-cli.md'),
].join('\n');

/** Options per script from contracts/cli.md: each `## npm run X` section, and each check's row. */
function contractOptions(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const opts = (text: string) => new Set([...text.matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)].map((m) => m[1]!));
  for (const section of contract.split(/^## /m).slice(1)) {
    const m = /^`npm run ([\w:-]+)/.exec(section);
    if (m) out.set(m[1]!, opts(section.split(/^## /m)[0]!));
  }
  for (const row of contract.matchAll(/^\| `npm run (check:[\w-]+)([^`]*)`/gm)) out.set(row[1]!, opts(row[2]!));
  return out;
}

/** `npm run …` commands in a Markdown file's code (fenced and inline). */
function commands(md: string): { script: string; options: string[]; line: string }[] {
  const found: { script: string; options: string[]; line: string }[] = [];
  const code = [...md.matchAll(/```[\s\S]*?```/g)].map((m) => m[0]).join('\n') + '\n' + [...md.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]).join('\n');
  for (const m of code.matchAll(/npm run ([\w:-]+)((?: [^\n|`]*)?)/g)) {
    const rest = m[2] ?? '';
    const options =
      rest.includes(' -- ') || rest.startsWith(' --') ? [...rest.matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)].map((x) => x[1]!).filter((o) => o !== '') : [];
    found.push({ script: m[1]!, options, line: m[0].trim() });
  }
  return found;
}

describe('the install and CI guides', () => {
  const allowed = contractOptions();

  it('the contract lists options for setup, deploy, doctor and every check', () => {
    for (const s of ['setup', 'deploy', 'doctor', 'check:migrations', 'check:portability', 'check:rollback-note', 'check:kit-link', 'check:workflows'])
      expect(allowed.has(s), s).toBe(true);
    expect([...allowed.get('setup')!]).toEqual(
      expect.arrayContaining(['yes', 'club-name', 'installation-id', 'invited-csv-urls', 'update-settings', 'skip-deploy']),
    );
    expect([...allowed.get('deploy')!]).toEqual(expect.arrayContaining(['ci', 'dry-run', 'skip-smoke', 'installation-id']));
  });

  it.each(['INSTALL.md', 'CI.md'])('docs/%s names only real scripts and contract options', (file) => {
    const cmds = commands(read('docs', file));
    expect(cmds.length).toBeGreaterThan(3);
    for (const c of cmds) {
      expect(pkg.scripts[c.script], `${file}: ${c.line}`).toBeDefined();
      const ok = allowed.get(c.script);
      if (!ok) {
        expect(c.options, `${file}: ${c.line} (no options in the contract)`).toEqual([]);
        continue;
      }
      for (const o of c.options) expect(ok.has(o), `${file}: ${c.line} uses --${o}, which contracts/cli.md doesn't list`).toBe(true);
    }
  });

  it('reads the options of the guides’ commands (the check would see a wrong one)', () => {
    const opts = commands(read('docs', 'INSTALL.md')).flatMap((c) => c.options);
    expect(opts).toEqual(expect.arrayContaining(['yes', 'club-name', 'custom-domain', 'dry-run', 'local']));
    expect(commands(['```text', 'npm run setup -- --no-such-option', '```'].join('\n'))[0]!.options).toEqual(['no-such-option']);
  });

  it('every option in the install guide’s setup table is in the contract', () => {
    const table = read('docs', 'INSTALL.md').split('### Every answer as an option')[1]!.split('###')[0]!;
    for (const m of table.matchAll(/^\| `--([a-z-]+)/gm)) expect(allowed.get('setup')!.has(m[1]!), `--${m[1]}`).toBe(true);
  });

  it('carries the release notice while radio-kit is a local link (FR-016a)', () => {
    if (kitDependency(read('package.json'))?.startsWith('file:')) expect(read('docs', 'INSTALL.md')).toMatch(/Not yet released for other clubs/);
  });

  it('has the anchors the commands and workflows point to', () => {
    expect(read('docs', 'INSTALL.md')).toMatch(/^## radio-kit access$/m);
    expect(read('docs', 'CI.md')).toMatch(/^## Rollback notes$/m);
    expect(read('docs', 'CI.md')).toMatch(/^## radio-kit$/m);
    expect(read('docs', 'CI.md')).toMatch(/^### Adopting a kit release$/m);
  });
});
