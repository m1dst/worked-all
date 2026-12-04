/**
 * 015 (contracts/notice.md): the season watch's texts, and the scan every text passes before it is
 * sent (FR-007): no callsign (003's pattern) and no email address. A text that fails is never sent;
 * the fixed "withheld" texts take its place (research R13).
 */
import { utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { CALLSIGN_PATTERN, scrub } from '../../apps/worker/src/refdata/jobs.js';
import type { StatusAction } from '../admin/status.js';
import type { SummaryReport } from '../admin/summary.js';
import { writeMarkers } from './notice.js';

const EMAIL = /[^\s@<>()[\]"'`]+@[^\s@<>()[\]"'`]+\.[A-Za-z]{2,}/;
const n = (x: number) => x.toLocaleString('en-GB');
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
/** Times as words: an ISO time (…00Z) would look like a callsign to the scan. */
const when = (t: number) => utcText(t);
const dayText = (t: number) => utcText(t).replace(/ at .*$/, '');

export class PersonalDataFound extends Error {}

/** FR-007: throws (without repeating what it found) when a text holds a callsign or an email. */
export function assertNoPersonalData(text: string | { title: string; body: string }): void {
  const all = typeof text === 'string' ? text : `${text.title}\n${text.body}`;
  if (new RegExp(CALLSIGN_PATTERN.source).test(all)) throw new PersonalDataFound('a callsign-like word');
  if (EMAIL.test(all)) throw new PersonalDataFound('an email address');
}

export const WITHHELD_ACTION: StatusAction = {
  code: 'watch-withheld',
  text: 'The watch withheld text that looked like personal data. Run it on your computer to see it',
  command: 'npm run watch -- --print',
};
export const WITHHELD_SUMMARY =
  "This week's summary was withheld because it held text that looked like personal data. Run `npm run watch -- --print --summary` on your computer to see it.";

export function unreadableAction(e: unknown): StatusAction {
  return { code: 'site-unreadable', text: `The watch couldn't read the site: ${scrub(e instanceof Error ? e.message : String(e))}`, command: 'npm run doctor' };
}

function item(a: StatusAction): string {
  return `- ${a.text}.\n  ${a.command ? `\`${a.command}\`` : 'Nothing to do: it clears by itself.'}`;
}

export function renderNotice(actions: readonly StatusAction[], at: number): { title: string; body: string } {
  const k = actions.length;
  return {
    title: `Season watch: ${plural(k, 'thing needs', 'things need')} you`,
    body: [
      writeMarkers(actions.map((a) => a.code)),
      '## Things that need you',
      '',
      ...actions.map(item),
      '',
      `Checked ${when(at)}. When everything here is dealt with, the next daily check closes this notice. What each line means: docs/OPERATIONS.md, "The season watch".`,
    ].join('\n'),
  };
}

export function renderNewComment(added: readonly StatusAction[], at: number): string {
  return [
    `New: ${plural(added.length, 'more thing needs', 'more things need')} you (checked ${when(at)}).`,
    '',
    ...added.map(item),
    '',
    'The notice above lists everything still open.',
  ].join('\n');
}

export const renderResolved = (at: number) => `Resolved: nothing needs you as of ${when(at)}.`;

export const summaryMarker = (year: number) => `<!-- worked-all-watch:summary:${year} -->`;
export const summaryTitle = (year: number) => `Season summary ${year}`;
export const summaryBody = (year: number) =>
  `${summaryMarker(year)}\nThe season watch adds a comment here every Monday: entrants, uploads and contacts for each active contest, and the site's health. Counts only.`;

export function renderSummary(r: SummaryReport, at: number): string {
  const h = r.health;
  const health = [
    h.countryVersion ? `country file ${h.countryVersion} (${plural(h.countryAgeDays ?? 0, 'day', 'days')} old)` : 'no country file',
    h.backupAgeDays === null ? 'no backup recorded' : `last backup ${plural(h.backupAgeDays, 'day', 'days')} ago`,
    h.busiestDay
      ? `busiest day ${Math.round(h.busiestDay.share * 100)} % of the write allowance${h.busiestDay.high ? ' ⚠ close to the daily limit (docs/FREE_TIER_BUDGET.md)' : ''}`
      : 'no writes recorded this week',
  ].join(' · ');
  const lines = [`### Week to ${dayText(at)}`, ''];
  if (!r.contests.length) lines.push('No contest is open or recently closed.');
  else
    lines.push(
      '| Contest | Entrants | Uploads (week) | Contacts (week) | Contacts (total) | Uploads close |',
      '|---|---|---|---|---|---|',
      ...r.contests.map(
        (c) =>
          `| ${c.title} (${c.id}) | ${n(c.entrants)} | ${n(c.uploadsWeek)} | ${n(c.contactsWeek)} | ${n(c.contactsTotal)} | ${
            c.daysToClose > 0 ? `in ${plural(c.daysToClose, 'day', 'days')}` : 'closed'
          } |`,
      ),
    );
  lines.push('', `Site: ${health}`);
  return lines.join('\n');
}
