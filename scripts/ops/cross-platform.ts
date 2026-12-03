/**
 * The cross-platform guard (009 FR-019; after War Machines' ADR-0019 guard). Organisers run setup,
 * deploy, doctor and the admin commands on Windows, macOS and Linux, but CI runs Linux only. These
 * rules find the patterns that usually break on Windows:
 *
 * - launching npm/npx/wrangler/vite/tsx/... by name: on Windows these are `.cmd` shims that
 *   `spawn` can't start without a shell. Run `process.execPath` with the `.js` entry instead;
 * - `shell: true`, or `exec`/`execSync` (shell strings): quoting differs between shells, and a
 *   shell turns arguments into an injection risk;
 * - paths built by hand from `process.cwd()`/`__dirname` with "/" or "\": use `node:path`;
 * - POSIX-only paths such as /tmp or /dev/null;
 * - `process.platform` outside the reviewed places;
 * - npm scripts with `VAR=value cmd`, single quotes, or rm/cp/mv/cat/export (sh only).
 */

export type Rule = 'shimmed-command' | 'shell-true' | 'shell-string' | 'hand-built-path' | 'posix-path' | 'platform-check';

export interface Issue {
  rule: Rule;
  line: number;
  text: string;
}

const SHIMMED = ['npm', 'npx', 'pnpm', 'yarn', 'node', 'tsx', 'wrangler', 'vite', 'vitest', 'playwright', 'eslint', 'prettier'];
const CALL = String.raw`\b(?:spawn|spawnSync|execFile|execFileSync|run|exec)\(\s*`;
const RULES: { rule: Rule; re: RegExp }[] = [
  { rule: 'shimmed-command', re: new RegExp(`${CALL}['"\`](?:${SHIMMED.join('|')})(?:\\.cmd|\\.exe)?['"\`]`) },
  { rule: 'shell-true', re: /\bshell:\s*true\b/ },
  { rule: 'shell-string', re: /import\s*\{[^}]*\b(?:exec|execSync)\b[^}]*\}\s*from\s*['"](?:node:)?child_process['"]/ },
  { rule: 'hand-built-path', re: /(?:process\.cwd\(\)|__dirname)\s*\+\s*['"`][\\/]|\$\{(?:process\.cwd\(\)|__dirname)\}[\\/]/ },
  { rule: 'posix-path', re: /['"`](?:\/tmp\/|\/dev\/null|\/usr\/|\/etc\/|~\/)/ },
  { rule: 'platform-check', re: /\bprocess\.platform\b/ },
];

/** Reviewed exceptions, by path relative to scripts/ (forward slashes). Each needs a reason. */
export const ALLOWED: Record<string, { rule: Rule; reason: string }[]> = {
  'lib/is-main.ts': [{ rule: 'platform-check', reason: 'isMain(): Windows paths compare without regard to case' }],
  'playground.ts': [{ rule: 'platform-check', reason: 'opens the browser with each platform’s opener (explorer.exe, open, xdg-open), without a shell' }],
};

/** Windows-unsafe patterns in one TypeScript source; comment lines are ignored. */
export function findIssues(source: string): Issue[] {
  const issues: Issue[] = [];
  source.split(/\r?\n/).forEach((text, i) => {
    const t = text.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    for (const { rule, re } of RULES) if (re.test(text)) issues.push({ rule, line: i + 1, text: t });
  });
  return issues;
}

/** sh-only syntax in npm scripts (they run under cmd.exe on Windows). */
export function findNpmScriptIssues(scripts: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [name, cmd] of Object.entries(scripts)) {
    if (/(?:^|\s)[A-Z_][A-Z0-9_]*=\S/.test(cmd)) out.push(`${name}: env prefix (VAR=value cmd) is sh-only`);
    if (cmd.includes("'")) out.push(`${name}: single quotes are not quotes in cmd.exe`);
    if (/(?:^|[\s;&|])(?:rm|cp|mv|export|cat|mkdir -p)\s/.test(cmd)) out.push(`${name}: sh-only command`);
  }
  return out;
}
