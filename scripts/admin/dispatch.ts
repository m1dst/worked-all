/**
 * `admin` routing (008 research R1): a group and command to a runner and its argument vector,
 * or to 008's own commands, or to help. Pure, so it is tested without running anything.
 */
import { closest, GROUPS, groupHelp, groupsHelp, type Group, type Runner } from './help.js';

export type Route =
  | { kind: 'help'; text: string }
  | { kind: 'usage'; text: string }
  | { kind: 'delegate'; runner: Exclude<Runner, 'admin'>; argv: string[] }
  | { kind: 'admin'; group: string; command: string | null; argv: string[] };

const byName = new Map(GROUPS.map((g) => [g.name, g]));
byName.set('list', byName.get('lists')!);

function unknown(kind: 'group' | 'command', input: string, names: readonly string[], g?: Group): Route {
  const near = closest(input, names);
  const head = kind === 'group' ? `admin has no group "${input}".` : `admin ${g!.name} has no command "${input}".`;
  return { kind: 'usage', text: [head, ...(near ? [`Did you mean ${near}?`] : []), '', g ? groupHelp(g) : groupsHelp()].join('\n') };
}

export function route(argv: readonly string[]): Route {
  const [first, second, ...rest] = argv;
  if (!first || first === 'help' || first === '--help' || first === '-h') {
    if (!second) return { kind: 'help', text: groupsHelp() };
    const g = byName.get(second);
    return g
      ? { kind: 'help', text: groupHelp(g) }
      : unknown(
          'group',
          second,
          GROUPS.map((x) => x.name),
        );
  }
  const g = byName.get(first);
  if (!g)
    return unknown(
      'group',
      first,
      GROUPS.map((x) => x.name),
    );
  if (g.commands.length === 0) return { kind: 'admin', group: g.name, command: null, argv: argv.slice(1) };
  if (!second || second === 'help' || second.startsWith('--')) return { kind: 'help', text: groupHelp(g) };
  const c = g.commands.find((x) => x.name === second);
  if (!c)
    return unknown(
      'command',
      second,
      g.commands.map((x) => x.name),
      g,
    );
  const runner = c.runner ?? g.runner;
  if (runner === 'admin') return { kind: 'admin', group: g.name, command: c.name, argv: rest };
  // The `contest` runner takes its command first (no group); every other runner takes the group.
  if (runner === 'contest') return { kind: 'delegate', runner, argv: [c.name, ...rest] };
  return { kind: 'delegate', runner, argv: [g.as ?? g.name, c.name, ...rest] };
}

/** True when the routed command writes to the database (the remote-write confirmation). */
export function writes(group: string, command: string | null, argv: readonly string[] = []): boolean {
  if (group === 'restore') return true;
  // 025: a re-run's dry run reads only.
  if (group === 'contest' && command === 'rerun' && argv.includes('--dry-run')) return false;
  // 026: the fun awards preview reads only; `on` and `off` write.
  if (group === 'results' && command === 'fun') return argv.includes('on') || argv.includes('off');
  // 033: the music's set and clear write only with --reason; show reads.
  if (group === 'wrapped' && argv[0] === 'music') return (argv[1] === 'set' || argv[1] === 'clear') && argv.includes('--reason');
  // 029: a Year on the Air preview reads only; publish, off and preview-picture write.
  if (group === 'wrapped') return argv.some((x) => x === 'publish' || x === 'off' || x === 'preview-picture');
  // 034: the detail backfill's dry run reads only; --apply writes.
  if (group === 'results' && command === 'detail') return argv.includes('--apply');
  // 030: quiet-days with no number shows the setting.
  if (group === 'settings' && command === 'quiet-days') return argv.some((x) => /^\d+$/.test(x));
  // 032: qrz status reads; rotate-secret is a dry run without --yes.
  if (group === 'qrz') return command === 'rotate-secret' && argv.includes('--yes');
  // 030: a backfill without --reason previews.
  if (group === 'activity') return argv.includes('--reason');
  return Boolean(byName.get(group)?.commands.find((c) => c.name === command)?.writes);
}
