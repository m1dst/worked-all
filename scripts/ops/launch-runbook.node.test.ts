/**
 * 013 T028 (US4; FR-009, SC-004): docs/LAUNCH.md, the owner's dated runbook. Every step has its six
 * fields, dates run in order up to 31 December 2026, every named command exists, every outward step
 * is marked "owner approval", and every follow-up for the owner in OPERATIONS.md is covered.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { route } from '../admin/dispatch.js';

const runbook = readFileSync('docs/LAUNCH.md', 'utf8');
const operations = readFileSync('docs/OPERATIONS.md', 'utf8');
const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;
const KIT_PACKAGE = join('..', 'radio-kit', 'package.json');

const FIELDS = ['When', 'Who', 'Approval', 'Command', 'Done when', 'Undo'] as const;
type Field = (typeof FIELDS)[number];
interface Step {
  n: number;
  title: string;
  fields: Partial<Record<Field, string>>;
  text: string;
}

const steps: Step[] = runbook
  .split(/^### /m)
  .slice(1)
  .map((block) => {
    const head = /^(\d+)\. (.+)$/m.exec(block);
    const fields: Partial<Record<Field, string>> = {};
    for (const f of FIELDS) {
      const m = new RegExp(`^- \\*\\*${f}:\\*\\* ([\\s\\S]*?)(?=^- \\*\\*|^#|(?![\\s\\S]))`, 'm').exec(block);
      if (m) fields[f] = m[1]!.trim();
    }
    return { n: head ? Number(head[1]) : NaN, title: head?.[2] ?? block.split('\n')[0]!, fields, text: block };
  });

/** Back-quoted commands in a step's Command field. */
const commandsOf = (s: Step) => [...(s.fields.Command ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
const OUTWARD =
  /git push|git tag|gh repo|gh secret|gh variable|wrangler secret|npm run setup|npm run deploy|npm run launch-check(?![^`]*--local)|kit:switch|--env remote/;

describe('docs/LAUNCH.md', () => {
  it('has numbered steps, in order', () => {
    expect(steps.length).toBeGreaterThanOrEqual(15);
    expect(steps.map((s) => s.n)).toEqual(steps.map((_, i) => i + 1));
  });

  it.each(steps.map((s) => [`${s.n}. ${s.title}`, s] as const))('%s: has When, Who, Approval, Command, Done when and Undo', (_, s) => {
    for (const f of FIELDS) expect(s.fields[f], `${s.n} ${f}`).toBeTruthy();
    expect(['owner', 'organiser', 'maintainer']).toContain(s.fields.Who);
    expect(s.fields.Approval).toMatch(/^(owner approval \(.+\)|none)$/);
  });

  it('dates run in order, on or before 31 December 2026; "after launch" only after the dated steps', () => {
    let last = '';
    let after = false;
    for (const s of steps) {
      const when = s.fields.When ?? '';
      if (when === 'after launch') {
        after = true;
        continue;
      }
      const m = /^by (\d{4}-\d{2}-\d{2})$/.exec(when);
      expect(m, `${s.n}: "${when}"`).not.toBeNull();
      expect(after, `${s.n} is dated after an "after launch" step`).toBe(false);
      expect(m![1]! >= last, `${s.n}: ${m![1]} before ${last}`).toBe(true);
      expect(m![1]! <= '2026-12-31').toBe(true);
      last = m![1]!;
    }
  });

  it('every step that touches a real account or a public place says "owner approval"', () => {
    const missing = steps.filter((s) => commandsOf(s).some((c) => OUTWARD.test(c)) && !s.fields.Approval?.startsWith('owner approval'));
    expect(missing.map((s) => `${s.n}. ${s.title}`)).toEqual([]);
  });

  it('every npm run <script> exists; every admin command routes; radio-kit commands exist in the kit', () => {
    const kit = existsSync(KIT_PACKAGE) ? (JSON.parse(readFileSync(KIT_PACKAGE, 'utf8')) as { scripts: Record<string, string> }).scripts : null;
    const problems: string[] = [];
    let named = 0;
    for (const s of steps)
      for (const c of commandsOf(s)) {
        const inKit = /^npm --prefix \.\.\/radio-kit run ([\w:-]+)/.exec(c);
        if (inKit) {
          named++;
          if (kit && !kit[inKit[1]!]) problems.push(`${s.n}: radio-kit has no script ${inKit[1]}`);
          continue;
        }
        const m = /^npm run ([\w:-]+)(?: -- (.*))?$/.exec(c);
        if (!m) continue;
        named++;
        if (!scripts[m[1]!]) problems.push(`${s.n}: no npm script ${m[1]}`);
        if (m[1] === 'admin' && m[2]) {
          const argv = [...m[2].matchAll(/"[^"]*"|\S+/g)].map((x) => x[0].replace(/^"|"$/g, ''));
          const r = route(argv);
          if (!['delegate', 'admin', 'help'].includes(r.kind)) problems.push(`${s.n}: admin ${m[2]} doesn't route`);
        }
      }
    expect(problems).toEqual([]);
    expect(named).toBeGreaterThanOrEqual(12);
  });

  it('covers every follow-up for the owner in OPERATIONS.md', () => {
    const section = operations.slice(operations.indexOf('## Follow-ups for the owner'));
    const bullets = [...section.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1]!);
    expect(bullets.length).toBeGreaterThanOrEqual(5);
    /** Each follow-up's lead words, and what its runbook step must contain. */
    const COVER: [RegExp, RegExp[]][] = [
      [/^War Machines/, [/War Machines/]],
      [/no tagged release/, [/git -C \.\.\/radio-kit tag -a v0\.1\.0/, /npm run kit:switch -- --tag v0\.1\.0/]],
      [/Before CI can pass/, [/git -C \.\.\/radio-kit push origin main/, /gh secret set RADIO_KIT_TOKEN/]],
      [/^Other clubs/, [/public/]],
      [/SDARC's own site/, [/npm run setup/, /gh secret set CLOUDFLARE_API_TOKEN/]],
    ];
    const uncovered = bullets.filter((b) => {
      const rule = COVER.find(([lead]) => lead.test(b));
      return !rule || !rule[1].every((re) => steps.some((s) => re.test(s.text)));
    });
    expect(uncovered).toEqual([]);
  });

  it('OPERATIONS.md and the README point to it', () => {
    expect(operations).toContain('[LAUNCH.md](LAUNCH.md)');
    expect(readFileSync('README.md', 'utf8')).toContain('docs/LAUNCH.md');
  });
});
