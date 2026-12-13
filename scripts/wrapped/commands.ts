/**
 * 029 (contracts/cli.md; ADR-0030): `npm run admin -- wrapped <year> [publish|off|preview-picture]`.
 * Reads every active member's contacts that count, works out each member's Year on the Air and the
 * club's in local Node (constitution I), and previews or publishes them. Never runs in a Worker.
 */
import { loadCompiledTable, type CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import { clubContext, clubYear, FUN_KINDS, memberYear, prepareMember, type ClubYear, type MemberYear, type PreparedMember } from '@worked-all/rules-engine';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { contactsThatCount, earlierContacts, membersForYear, schemesOf } from '../../apps/worker/src/wrapped/read.js';
import { offStmts, pictureStmts, publishStmts } from '../../apps/worker/src/wrapped/publish.js';
import { ok, parseArgs, reasonOf, UsageError, type CommandResult } from '../admin/args.js';
import type { AdminContext } from '../admin/context.js';

const USAGE = 'usage: wrapped <year> [publish|off|preview-picture] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--reason "<why>"] [--json]';
/** A member row this big draws a warning (the limit is 8 KB). */
const ROW_WARN = 6 * 1024;
const ROW_LIMIT = 8192;
const CLUB_LIMIT = 16384;

/** Makes the edition's link-preview PNG, or null when it can't (no browser installed). */
export type PictureMaker = (input: { year: number; clubName: string; clubLogo: string | null }) => Promise<Uint8Array | null>;

export interface WrappedDeps {
  picture?: PictureMaker;
}

const day = (s: string, flag: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const t = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000 : NaN;
  if (!m || !Number.isFinite(t) || new Date(t * 1000).toISOString().slice(0, 10) !== s) throw new UsageError(`--${flag} must be a date, YYYY-MM-DD.`);
  return t;
};

const DAY = 86_400;
const fmt = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/** The cards a member's story would show (Hello, the big number and the summary always). */
export function cardCount(m: MemberYear): number {
  if (m.short) return 2;
  const blocks = [m.contacts > 0, m.bands, m.modes, m.world, m.newForYou, m.furthest, m.rarest, m.buddy, m.grids, m.outdoors, m.schemes].filter(Boolean).length;
  return 3 + blocks + 1; // Hello, big number, personality … summary
}

interface Worked {
  year: number;
  from: number;
  to: number;
  countryVersion: string;
  members: { playerId: number; callsign: string; figures: MemberYear; bytes: number }[];
  optedOut: string[];
  club: ClubYear | null;
  checks: string[];
}

async function work(c: AdminContext, year: number, from: number, to: number): Promise<Worked> {
  const store = createD1RefStore(c.db);
  const v = await store.latestVersion({ compiled: true });
  if (!v?.compiledJson) throw new UsageError('This database has no country file yet; import one first (npm run admin -- refdata country check).');
  const table = loadCompiledTable(JSON.parse(v.compiledJson) as CompiledCountryTable);
  const funLabel = (k: string) => FUN_KINDS.find((x) => x.id === k)?.label ?? k;
  const yearFrom = Date.UTC(year, 0, 1) / 1000;
  const yearTo = Date.UTC(year + 1, 0, 1) / 1000;

  const all = await membersForYear(c.db);
  const clubCalls = new Set(all.flatMap((m) => [m.callsign, ...m.aliases]));
  const prepared: PreparedMember[] = [];
  const checks: string[] = [];
  for (const m of all) {
    c.progress?.(`Reading ${m.callsign}…`);
    const contacts = await contactsThatCount(c.db, m.playerId, from, to);
    if (contacts.length === 0) continue;
    const earlier = await earlierContacts(c.db, m.playerId, from);
    const schemes = await schemesOf(c.db, m.playerId, yearFrom, yearTo, funLabel);
    prepared.push(prepareMember({ playerId: m.playerId, callsign: m.callsign, contacts, earlier, schemes }, table, m.choice));
    const perHour = new Map<number, number>();
    for (const q of contacts) perHour.set(Math.floor(q.qso.qsoAt / 3600), (perHour.get(Math.floor(q.qso.qsoAt / 3600)) ?? 0) + 1);
    if ([...perHour.values()].some((n) => n > 1000)) checks.push(`${m.callsign}: more than 1,000 contacts in one hour`);
    if (contacts.some((q) => q.qso.qsoAt > c.now)) checks.push(`${m.callsign}: contacts dated in the future`);
  }
  const basics = prepared.map((p) => p.basics);
  const ctx = clubContext(basics, clubCalls);
  const members: Worked['members'] = [];
  for (const p of prepared) {
    if (p.basics.choice === 'none') continue;
    const figures = memberYear(p, ctx, { from, to });
    const bytes = JSON.stringify(figures).length;
    if (bytes > ROW_LIMIT) throw new Error(`${p.basics.callsign}'s figures are ${bytes} bytes, over the ${ROW_LIMIT}-byte limit.`);
    if (bytes > ROW_WARN) checks.push(`${p.basics.callsign}: figures are ${bytes} bytes (the limit is ${ROW_LIMIT})`);
    if ((figures.furthest?.km ?? 0) > 20_000) checks.push(`${p.basics.callsign}: furthest contact ${figures.furthest!.km} km`);
    members.push({ playerId: p.basics.playerId, callsign: p.basics.callsign, figures, bytes });
  }
  const club = clubYear(basics);
  if (club && JSON.stringify(club).length > CLUB_LIMIT) throw new Error(`The club's figures are over the ${CLUB_LIMIT}-byte limit.`);
  return {
    year,
    from,
    to,
    countryVersion: v.id,
    members,
    optedOut: prepared.filter((p) => p.basics.choice === 'none').map((p) => p.basics.callsign),
    club,
    checks,
  };
}

function report(w: Worked): string {
  const counts = w.members.map((m) => cardCount(m.figures)).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor((counts.length - 1) / 2)]! : 0;
  return [
    `Year on the Air ${w.year}: ${fmt(w.from)} to ${fmt(w.to - DAY)} (UTC), country file ${w.countryVersion}`,
    `Members with a story: ${w.members.length} (${w.members.filter((m) => m.figures.short).length} short)`,
    `Left out by their choice: ${w.optedOut.length ? w.optedOut.join(', ') : 'none'}`,
    counts.length ? `Cards per member: ${counts[0]} to ${counts.at(-1)} (median ${median})` : 'Cards per member: —',
    w.club
      ? `Club card: ${w.club.members} members, ${w.club.contacts.toLocaleString('en-GB')} contacts, ${w.club.countries} countries`
      : 'Club card: not shown (fewer than 3 members taking part)',
    w.checks.length ? ['Checks:', ...w.checks.map((x) => `  ${x}`)].join('\n') : 'Checks: nothing looks odd',
  ].join('\n');
}

const summary = (w: Worked) => ({
  year: w.year,
  from: fmt(w.from),
  to: fmt(w.to - DAY),
  countryVersion: w.countryVersion,
  members: w.members.map((m) => ({ callsign: m.callsign, cards: cardCount(m.figures), bytes: m.bytes, figures: m.figures })),
  optedOut: w.optedOut,
  club: w.club,
  checks: w.checks,
});

async function makePicture(c: AdminContext, year: number, reason: string, deps: WrappedDeps): Promise<string> {
  if (!deps.picture) return 'Link-preview picture: not made here.';
  const settings = (
    await c.db.prepare("SELECT key, value_json FROM settings WHERE key IN ('club.name', 'club.logo')").all<{ key: string; value_json: string }>()
  ).results;
  const get = (k: string) => {
    const v = settings.find((s) => s.key === k)?.value_json;
    const x: unknown = v === undefined ? null : JSON.parse(v);
    return typeof x === 'string' && x ? x : null;
  };
  const png = await deps.picture({ year, clubName: get('club.name') ?? 'Our club', clubLogo: get('club.logo') });
  if (!png)
    return `Link-preview picture: not made, because Playwright's Chromium isn't installed. Install it with "npx playwright install chromium", then run: npm run admin -- wrapped ${year} preview-picture --reason "…"`;
  await c.db.batch(pictureStmts(c.db, year, png, c.now, { actor: c.actor, reason }));
  return `Link-preview picture: made (${Math.round(png.byteLength / 1024)} KB).`;
}

export async function wrappedCommand(c: AdminContext, argv: readonly string[], deps: WrappedDeps = {}): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [yearArg, action, extra] = a.positional;
  if (!yearArg || !/^\d{4}$/.test(yearArg) || extra !== undefined) throw new UsageError(USAGE);
  const year = Number(yearArg);
  if (year < 2000 || year > 2999) throw new UsageError(USAGE);
  if (action !== undefined && !['publish', 'off', 'preview-picture'].includes(action)) throw new UsageError(USAGE);

  if (action === 'off') {
    const reason = reasonOf(a);
    const row = await c.db.prepare('SELECT members FROM wrapped_years WHERE year = ?1').bind(year).first<{ members: number }>();
    if (!row) return ok(`There is no ${year} edition to take down.`, { year, removed: false });
    await c.db.batch(offStmts(c.db, year, c.now, { actor: c.actor, reason, members: row.members }));
    return ok(`The ${year} edition was taken down: ${row.members} member stories and the club card removed.`, { year, removed: true });
  }

  if (action === 'preview-picture') {
    const reason = reasonOf(a);
    if (!(await c.db.prepare('SELECT 1 FROM wrapped_years WHERE year = ?1').bind(year).first()))
      return { code: 1, text: `There is no ${year} edition.`, json: { error: 'no_edition' } };
    return ok(await makePicture(c, year, reason, deps), { year });
  }

  const from = a.has('from') ? day(a.get('from')!, 'from') : Date.UTC(year, 0, 1) / 1000;
  const to = (a.has('to') ? day(a.get('to')!, 'to') : Date.UTC(year, 10, 30) / 1000) + DAY;
  if (new Date(from * 1000).getUTCFullYear() !== year || to > Date.UTC(year + 1, 0, 1) / 1000) throw new UsageError(`The period must lie within ${year}.`);
  if (from >= to) throw new UsageError('--from must not be after --to.');
  const reason = action === 'publish' ? reasonOf(a) : null;

  const w = await work(c, year, from, to);
  if (action !== 'publish')
    return { code: 0, text: `${report(w)}\n\nPreview: nothing was written. Add publish --reason "<why>" to publish.`, json: summary(w) };

  const republish = !!(await c.db.prepare('SELECT 1 FROM wrapped_years WHERE year = ?1').bind(year).first());
  const detail = { members: w.members.length, club: !!w.club, countryVersion: w.countryVersion, from: fmt(w.from), to: fmt(w.to - DAY), republish };
  const stmts = publishStmts(
    c.db,
    { year, from, to, countryVersion: w.countryVersion, publishedAt: c.now },
    w.members.map((m) => ({ playerId: m.playerId, figures: m.figures })),
    w.club,
    { actor: c.actor, reason: reason!, detail },
  );
  await c.db.batch(stmts);
  const picture = await makePicture(c, year, reason!, deps);
  return ok(
    `${report(w)}\n\n${republish ? 'Republished' : 'Published'}: ${w.members.length} member stories${w.club ? ' and the club card' : ''}.\n${picture}`,
    {
      ...summary(w),
      published: true,
      republish,
    },
  );
}
