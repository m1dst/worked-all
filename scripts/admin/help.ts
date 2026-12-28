/**
 * The `admin` groups and their commands (008 contracts/cli.md), for routing and help. Delegated
 * groups run an existing command unchanged (research R1); `admin` groups are 008's own commands.
 */
export type Runner = 'entrants' | 'refdata' | 'contest' | 'scoring' | 'archive' | 'results' | 'admin';

export interface Command {
  name: string;
  args: string;
  line: string;
  /** Which runner handles it (default: the group's). */
  runner?: Runner;
  /** True for commands that write to the database. */
  writes?: boolean;
}

export interface Group {
  name: string;
  line: string;
  runner: Runner;
  /** The runner's own group name, when it differs (admin `lists` → refdata `list`). */
  as?: string;
  commands: Command[];
}

const R = '--reason "…"';

export const GROUPS: readonly Group[] = [
  { name: 'status', line: 'What needs attention: contests, re-scoring, allowances, country file, members, requests, backups', runner: 'admin', commands: [] },
  // 015: the weekly season summary (counts only), as the season watch posts it.
  { name: 'summary', line: "This week: entrants, uploads and contacts per active contest, and the site's health", runner: 'admin', commands: [] },
  {
    name: 'contest',
    line: 'Create, check, preview, publish and amend contests',
    runner: 'admin',
    commands: [
      {
        name: 'new',
        args: '--from <preset or contest> --id <new-id> [--year <yyyy>] [--title "…"] [--out <file>] [--force]',
        line: 'A rules file for next year, dates moved',
      },
      { name: 'check', args: '<file>…', line: 'Every validation error and warning, with where it is' },
      { name: 'rules', args: '<file or contest>', line: 'The generated rules page as text' },
      { name: 'draft', args: `<file> ${R}`, line: 'Register a rules file as a draft', writes: true },
      { name: 'publish', args: `<contest> ${R}`, line: 'Publish a draft (asks first)', writes: true },
      {
        name: 'preview',
        args: '<file or contest> [--logs <files or folder>] [--stored] [--board <id>] [--top <n>]',
        line: 'Score rules locally; writes nothing',
      },
      {
        name: 'amend',
        args: `<contest> <file> [--secrets <file>] ${R} [--now]`,
        line: 'Audited rules amendment of a published, open or closed contest, or of the wording alone in any status (secret bonuses only before their reveal)',
        writes: true,
      },
      {
        name: 'cards',
        args: '<contest> [--callsign <CALL>] [--verify]',
        line: "A Bingo contest's fingerprint, its seed once uploads close, a card, and a check of every stored card",
      },
      {
        name: 'secrets',
        args: '<contest> [--verify] [--show] [--contacts [--scope <id>]]',
        line: "A contest's secret bonus fingerprints and reveal times; the rules (--show) and the contacts they applied to (--contacts) for organisers",
      },
      {
        name: 'bonuses',
        args: 'pool | draw <file> --spec 3x1,2x1 [--seed <text>] [--exclude …] [--dry-run] | redraw <file> --secrets <file> --scope <id> | seal <file> --secrets <file> | show <file> --secrets <file>',
        line: "Secret bonuses: list the rule pool, draw a contest's rules at random (to a private file, fingerprints into the contest), redraw one period, seal hand edits, show them",
        writes: true,
      },
      {
        name: 'rerun',
        args: `<contest> --from <folder> [--dry-run] [--expect <file>] [--rules <file>] [--note "…"] [--restore <CALL>] [--also-counts-for <id>] ${R}`,
        line: "Import members' logs into a finished contest (closed or judging); --dry-run reports and scores, writing nothing",
        writes: true,
      },
      {
        name: 'register',
        args: `<file> --status <s> [--secrets <file>] ${R}`,
        line: 'Register or replace a contest, with its secret bonuses (refdata)',
        runner: 'refdata',
        writes: true,
      },
      { name: 'pin', args: `<contest> <version> ${R}`, line: "Pin a draft contest's country file (refdata)", runner: 'refdata', writes: true },
      { name: 'validate', args: '<file>…', line: 'Validate rules or list files (contest)', runner: 'contest' },
      { name: 'score', args: '<file> --log <adi> --entrant <CALL>', line: 'Score one log against a rules file (contest)', runner: 'contest' },
      { name: 'explain', args: '<file> --log <adi> --entrant <CALL>', line: 'One line per contact (contest)', runner: 'contest' },
    ],
  },
  {
    name: 'results',
    line: 'Lifecycle, judges’ adjustments, awards, finalising and corrections',
    runner: 'results',
    commands: [
      { name: 'status', args: '<contest>', line: 'Status, next step, whether it can be finalised' },
      { name: 'advance', args: `<contest> ${R}`, line: 'Make overdue time-based steps now', writes: true },
      { name: 'adjust', args: `<contest> disallow|points|disqualify … --public "…" ${R}`, line: 'A judges’ adjustment', writes: true },
      { name: 'adjustments', args: '<contest> [--all]', line: 'Adjustments with reasons and notes' },
      { name: 'undo', args: `<contest> <adjustment-id> ${R}`, line: 'Undo an adjustment', writes: true },
      { name: 'awards', args: '<contest>', line: 'The award preview, with every decision' },
      { name: 'finalise', args: `<contest> ${R}`, line: 'Publish the results', writes: true },
      { name: 'correct', args: `<contest> --note "…" ${R}`, line: 'Publish corrections as a new revision', writes: true },
      { name: 'fun', args: `<contest> [on|off [--leave-out …] ${R}]`, line: 'Fun awards: preview, or switch on or off', writes: true },
      {
        name: 'detail',
        args: `<contest>|--all [--apply ${R}]`,
        line: "Fill period tables' contacts, bonus counts and best contacts for contests scored before them (dry run unless --apply)",
        writes: true,
      },
    ],
  },
  {
    name: 'entrants',
    line: 'Entrant accounts',
    runner: 'entrants',
    commands: [
      { name: 'list', args: '[--status <s>]', line: 'Entrants' },
      { name: 'show', args: '<CALL>', line: 'One entrant' },
      { name: 'suspend', args: `<CALL> ${R}`, line: 'Suspend sign-in', writes: true },
      { name: 'restore', args: `<CALL> ${R}`, line: 'Lift a suspension', writes: true },
      { name: 'delete', args: `<CALL> --confirm <CALL> ${R}`, line: 'Delete an account and its data', writes: true },
      {
        name: 'home-countries',
        args: `<contest>|--all [--apply ${R}]`,
        line: "Set each entry's home country, for the flag beside callsigns (dry run unless --apply)",
        writes: true,
      },
    ],
  },
  {
    name: 'recovery',
    line: 'Account recovery codes',
    runner: 'entrants',
    commands: [{ name: 'issue', args: `<CALL> ${R}`, line: 'Issue a one-time recovery code', writes: true }],
  },
  {
    name: 'aliases',
    line: 'Alias callsigns',
    runner: 'entrants',
    commands: [
      { name: 'pending', args: '', line: 'Requests waiting' },
      { name: 'approve', args: `<request-id> ${R}`, line: 'Approve a request', writes: true },
      { name: 'reject', args: `<request-id> ${R}`, line: 'Reject a request', writes: true },
      { name: 'add', args: `<CALL> <ALIAS> ${R}`, line: 'Add an alias', writes: true },
      { name: 'revoke', args: `<ALIAS> ${R}`, line: 'Revoke an alias', writes: true },
      { name: 'primary', args: `<ACCOUNT> <CALLSIGN> ${R}`, line: 'Make an approved alias the main callsign (040)', writes: true },
    ],
  },
  {
    name: 'avatars',
    line: "Entrants' photos (027)",
    runner: 'entrants',
    commands: [
      { name: 'pending', args: '', line: 'Photos waiting for approval' },
      { name: 'approve', args: '<id> [--reason "<why>"]', line: 'Approve a waiting photo', writes: true },
      { name: 'reject', args: `<id> ${R}`, line: 'Reject a waiting photo; the entrant sees the reason', writes: true },
      { name: 'remove', args: `<CALL> ${R}`, line: "Remove an entrant's photo; they see the reason", writes: true },
    ],
  },
  {
    name: 'entries',
    line: 'Contest entries',
    runner: 'entrants',
    commands: [
      { name: 'add', args: `<contest> <CALL> ${R}`, line: 'Enter someone', writes: true },
      { name: 'withdraw', args: `<contest> <CALL> ${R}`, line: 'Withdraw an entry', writes: true },
      { name: 'restore', args: `<contest> <CALL> ${R}`, line: 'Restore a withdrawn entry', writes: true },
      { name: 'set-group', args: `<contest> <CALL> <GROUP> ${R}`, line: 'Set the entry’s group', writes: true },
      { name: 'set-declaration', args: `<contest> <CALL> <id>=<value> ${R}`, line: 'Set a declaration', writes: true },
    ],
  },
  {
    name: 'registration',
    line: 'Who can create an account',
    runner: 'entrants',
    commands: [
      { name: 'show', args: '', line: 'The registration mode' },
      { name: 'mode', args: `<open|members|allowlist|closed> ${R}`, line: 'Change it', writes: true },
    ],
  },
  {
    name: 'allowlist',
    line: 'Callsigns allowed to register',
    runner: 'entrants',
    commands: [
      { name: 'add', args: `<CALL>… ${R}`, line: 'Allow', writes: true },
      { name: 'remove', args: `<CALL>… ${R}`, line: 'Remove', writes: true },
    ],
  },
  {
    name: 'settings',
    line: 'Site settings',
    runner: 'entrants',
    commands: [
      { name: 'club-name', args: `"<name>" ${R}`, line: 'The club’s name', writes: true },
      { name: 'club-url', args: `<url>|--clear ${R}`, line: 'The club’s website (the logo and footer link to it)', writes: true },
      { name: 'logo', args: `set <file>|clear ${R}`, line: 'The club’s logo (PNG, JPEG or WebP, up to 60,000 bytes)', writes: true },
      { name: 'logo show', args: '', line: 'Whether a logo is set, its type and size' },
      { name: 'invite', args: `<email|url>|--clear ${R}`, line: 'The footer’s “Would your club like to run Worked All?” contact', writes: true },
      { name: 'source-url', args: `<url>|--clear ${R}`, line: 'Where the source code is (the footer links to it)', writes: true },
      { name: 'analytics', args: `<site token>|--clear ${R}`, line: 'Count visits with Cloudflare Web Analytics (off unless set)', writes: true },
      { name: 'quiet-days', args: `[<7–365> ${R}]`, line: 'Days without an upload before a member counts as gone quiet (Activity)' },
    ],
  },
  {
    name: 'country',
    line: 'The country file',
    runner: 'refdata',
    commands: [
      { name: 'check', args: '', line: 'Fetch and stage the latest file', writes: true },
      { name: 'import', args: '<file>', line: 'Import a file', writes: true },
      { name: 'versions', args: '', line: 'Versions held' },
      { name: 'diff', args: '<version> <version>', line: 'What changed' },
      { name: 'why', args: '<call> [--version <v>]', line: 'Which entity a callsign resolves to' },
    ],
  },
  // 024: organisers in the site (the first one is made here; the command line can always add or remove).
  {
    name: 'organisers',
    line: 'Who can manage the site as an organiser',
    runner: 'admin',
    commands: [
      { name: 'list', args: '', line: 'The organisers (whether each gave an email; never the address)' },
      { name: 'add', args: `<CALL> ${R}`, line: 'Make a registered entrant an organiser', writes: true },
      { name: 'remove', args: `<CALL> ${R} [--force]`, line: 'Remove an organiser (--force for the last one)', writes: true },
    ],
  },
  {
    name: 'members',
    line: 'The members list sync',
    runner: 'refdata',
    commands: [
      { name: 'sync', args: '', line: 'Sync from the membership sheet', writes: true },
      { name: 'confirm', args: `<run> ${R}`, line: 'Apply a held sync', writes: true },
      { name: 'reject', args: `<run> ${R}`, line: 'Set a held sync aside; the list is unchanged', writes: true },
      { name: 'why', args: '<call> [--at <date>]', line: 'Whether a callsign was a member' },
    ],
  },
  {
    name: 'lists',
    as: 'list',
    line: 'Lists (members, invited, others)',
    runner: 'refdata',
    commands: [
      { name: 'show', args: '<name>', line: 'A list' },
      { name: 'add', args: `<name> <call> ${R}`, line: 'Add an override', writes: true },
      { name: 'remove', args: `<name> <call> ${R}`, line: 'Remove by override', writes: true },
      { name: 'withdraw', args: `<override-id> ${R}`, line: 'Withdraw an override', writes: true },
      { name: 'overrides', args: '<name>', line: 'Overrides in force' },
      { name: 'import', args: `<name> --group G <file> ${R}`, line: 'Import a list', writes: true },
      { name: 'diff', args: '<name> <revA> <revB>', line: 'Revisions compared' },
    ],
  },
  {
    name: 'scoring',
    line: 'Rebuilds, re-scoring jobs, explanations and the scoring runner switch',
    runner: 'scoring',
    commands: [
      { name: 'rebuild', args: `<contest>|--all [--apply ${R}]`, line: 'Rebuild from contacts and compare' },
      { name: 'requests', args: '', line: 'Re-score requests' },
      { name: 'jobs', args: '[--contest <id>] [--status <s>]', line: 'Re-scoring jobs' },
      { name: 'step', args: '[--max <n>]', line: 'Run jobs now', writes: true },
      { name: 'explain', args: '<contest> <CALL> <fingerprint>', line: 'Why a contact counts or not' },
      { name: 'snapshot', args: '[--contest <id>]', line: 'Take rank snapshots', writes: true },
      { name: 'runner', args: `on|off ${R}`, line: 'Switch the scoring runner on or off', writes: true },
    ],
  },
  {
    name: 'archive',
    line: 'Past results tables',
    runner: 'archive',
    commands: [
      { name: 'validate', args: '<file>', line: 'Check an archive file' },
      { name: 'import', args: `<file> ${R}`, line: 'Import it', writes: true },
      { name: 'list', args: '', line: 'Archived schemes' },
      { name: 'show', args: '<id>', line: 'One scheme' },
      { name: 'remove-row', args: `<id> <table> <CALL> ${R}`, line: 'Remove someone from a past table', writes: true },
      { name: 'delete', args: `<id> ${R}`, line: 'Delete a scheme', writes: true },
    ],
  },
  // 029: Year on the Air (the year is the first argument; preview reads only).
  {
    name: 'wrapped',
    line: 'Year on the Air: <year> to preview, then publish|off|preview-picture --reason "…" [--from YYYY-MM-DD] [--to YYYY-MM-DD]; music set <file> --title --artist --licence | show | clear: the stories’ music (MP3, Ogg, WAV or M4A, up to 2 MB)',
    runner: 'admin',
    commands: [],
  },
  // 030: the organiser activity summaries (without --reason, a preview).
  {
    name: 'activity',
    line: 'Organiser activity summaries',
    runner: 'admin',
    commands: [{ name: 'backfill', args: `[${R}]`, line: 'Rebuild the weekly summaries from past uploads (a preview without --reason)' }],
  },
  // 031: the weekly newsletter (reads only; the address, note, hold and send are on the Organiser page).
  {
    name: 'newsletter',
    line: 'The weekly newsletter',
    runner: 'admin',
    commands: [
      { name: 'show', args: '', line: 'The settings (address masked) and this week’s issue' },
      { name: 'preview', args: '[--week 2027-W09] [--out <file.html>]', line: 'Gather and render a week’s issue to a local file, storing and sending nothing' },
    ],
  },
  // 032: QRZ logbook keys (no member is named; rotation never prints a secret).
  {
    name: 'qrz',
    line: 'QRZ logbook keys kept on the site',
    runner: 'admin',
    commands: [
      { name: 'status', args: '', line: 'Links by where the key is kept, overdue and refused counts, the last day’s pulls (reads only)' },
      {
        name: 'rotate-secret',
        args: '[--yes]',
        line: 'Re-seal kept keys from QRZ_KEY_SECRET_OLD to QRZ_KEY_SECRET (taken from this shell); a dry run without --yes',
      },
    ],
  },
  { name: 'backup', line: 'Back up the database to data/private/backups/ [--encrypt] [--out <dir>]', runner: 'admin', commands: [] },
  { name: 'restore', line: 'Restore a backup: --file <backup> [--force-overwrite --confirm <database>] [--dry-run]', runner: 'admin', commands: [] },
];

export const COMMON_OPTIONS = 'Options: --env local|remote (default local)  --as <name>  --config <wrangler config>  --persist-to <dir>  --json  --yes';

export function groupsHelp(): string {
  const w = Math.max(...GROUPS.map((g) => g.name.length));
  return [
    'usage: npm run admin -- <group> <command> [arguments] [options]',
    '       npm run admin -- help <group>',
    '',
    ...GROUPS.map((g) => `  ${g.name.padEnd(w)}  ${g.line}`),
    '',
    COMMON_OPTIONS,
    'Writes need --reason "…"; writes to the live database ask first unless --yes. Runbook: docs/OPERATIONS.md',
  ].join('\n');
}

export function groupHelp(g: Group): string {
  if (g.commands.length === 0) return `admin ${g.name}: ${g.line}`;
  return [`admin ${g.name}: ${g.line}`, '', ...g.commands.map((c) => `  ${g.name} ${c.name}${c.args ? ` ${c.args}` : ''}\n      ${c.line}`)].join('\n');
}

export function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return d[b.length]!;
}

export function closest(input: string, names: readonly string[]): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const n of names) {
    const dist = levenshtein(input.toLowerCase(), n);
    if (dist < bestD) [best, bestD] = [n, dist];
  }
  return best !== null && bestD <= Math.max(2, Math.floor(input.length / 2)) ? best : null;
}
