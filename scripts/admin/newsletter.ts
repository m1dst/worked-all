/**
 * 031 (contracts/cli.md): `npm run admin -- newsletter show | preview [--week 2027-W09] [--out file.html]`.
 * Both read only. `preview` gathers and renders a week's issue without storing it and writes the HTML
 * and a `.txt` beside it, for checking in mail clients. Sending, the address, the note and holding
 * are on the Organiser page (only the Worker has the email binding).
 */
import { maskEmail } from '../../apps/worker/src/organisers/role.js';
import { loadEmailClub } from '../../apps/worker/src/newsletter/club.js';
import { emptyFacts } from '../../apps/worker/src/newsletter/facts.js';
import { gatherSection, SECTIONS } from '../../apps/worker/src/newsletter/gather.js';
import { loadIssue, nextSendAt } from '../../apps/worker/src/newsletter/issues.js';
import { renderIssue } from '../../apps/worker/src/newsletter/render.js';
import { loadNewsletterSettings } from '../../apps/worker/src/newsletter/settings.js';
import { issueMonday, mondayOf, mondayOfWeek, weekOf, weekRange } from '../../apps/worker/src/newsletter/week.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { ok, parseArgs, UsageError, type CommandResult } from './args.js';
import { notPrivate, type AdminContext } from './context.js';

const USAGE = 'usage: newsletter show | newsletter preview [--week 2027-W09] [--out <file.html>]';
const iso = (t: number | null | undefined) => (t ? new Date(t * 1000).toISOString().replace('.000Z', 'Z') : null);

export async function newsletterCommand(c: AdminContext, command: string | null, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  if (command === 'show') return show(c);
  if (command === 'preview') return preview(c, a.get('week'), a.get('out'));
  throw new UsageError(USAGE);
}

async function show(c: AdminContext): Promise<CommandResult> {
  const s = await loadNewsletterSettings(c.db);
  const week = weekOf(issueMonday(c.now));
  const issue = await loadIssue(c.db, week);
  const json = {
    address: s.to ? maskEmail(s.to) : null,
    status: s.to ? s.status : null,
    quiet: s.quiet,
    origin: s.origin,
    note: s.note ? { week: s.note.week, length: s.note.text.length } : null,
    issue: issue && { week: issue.week, state: issue.state, gatheredAt: iso(issue.gathered_at), sentAt: iso(issue.sent_at), failure: issue.failure },
    nextSend: iso(nextSendAt(c.now)),
  };
  const lines = [
    `List address: ${json.address ?? 'not set (nothing is prepared or sent)'}${json.status ? ` (last test: ${json.status})` : ''}`,
    `Quiet weeks: ${s.quiet === 'skip' ? 'send nothing' : 'send a short issue'}`,
    `Site address: ${s.origin ?? 'not known yet (set on the Organiser page)'}`,
    `Note: ${json.note ? `${json.note.length} characters, for ${json.note.week}` : 'none'}`,
    json.issue
      ? `Issue ${json.issue.week}: ${json.issue.state}${json.issue.gatheredAt ? `, gathered ${json.issue.gatheredAt}` : ''}${json.issue.sentAt && json.issue.state === 'sent' ? `, sent ${json.issue.sentAt}` : ''}${json.issue.failure && json.issue.state === 'failed' ? ` (${json.issue.failure})` : ''}`
      : `Issue ${week}: not prepared yet`,
    `Next send: ${json.nextSend}`,
  ];
  return ok(lines.join('\n'), json);
}

async function preview(c: AdminContext, weekArg: string | undefined, out: string | undefined): Promise<CommandResult> {
  const monday = weekArg === undefined ? mondayOf(c.now) : mondayOfWeek(weekArg);
  if (monday === null) throw new UsageError(`--week takes an ISO week like 2027-W09. ${USAGE}`);
  if (!c.files) return { code: 1, text: 'This command writes a file; run it from the command line.', json: { error: 'no_files' } };
  const week = weekOf(monday);
  const file = out ?? `data/private/newsletter-${week}.html`;
  if (!/\.html?$/i.test(file)) throw new UsageError(`--out names an .html file. ${USAGE}`);
  if (!(await c.files.isPrivate(file))) return { code: 1, text: notPrivate(file), json: { error: 'not_private' } };
  const s = await loadNewsletterSettings(c.db);
  const origin = s.origin ?? 'https://example.invalid';
  const { from, to } = weekRange(monday);
  const facts = emptyFacts(week, from, to, c.now);
  const store = createD1RefStore(c.db);
  for (const name of SECTIONS) {
    c.progress?.(`Gathering ${name}…`);
    await gatherSection(name, { db: c.db, store, monday, now: c.now }, facts);
  }
  const note = s.note?.week === week ? s.note.text : null;
  const short = facts.quiet && s.quiet === 'short';
  if (facts.quiet && s.quiet === 'skip')
    return ok(`${week} was a quiet week: with quiet weeks set to "send nothing", no issue would be sent.`, { week, quiet: true, sent: false });
  const r = renderIssue(facts, note, await loadEmailClub(c.db), origin, { short });
  const txt = file.replace(/\.html?$/i, '.txt');
  await c.files.write(file, r.html);
  await c.files.write(txt, r.text);
  const size = new TextEncoder().encode(r.html).length;
  return ok(
    [
      `Subject: ${r.subject}`,
      `Wrote ${file} (${(size / 1024).toFixed(1)} KB) and ${txt}. Nothing was stored or sent.`,
      ...(s.origin ? [] : ['The site address isn’t known yet, so links point at example.invalid; set the list address on the Organiser page first.']),
    ].join('\n'),
    { week, subject: r.subject, html: file, text: txt, bytes: size, quiet: facts.quiet },
  );
}
