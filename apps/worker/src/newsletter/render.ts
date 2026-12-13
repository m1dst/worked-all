/**
 * 031 (contracts/email.md; FR-005–FR-005e): an issue's subject, HTML and plain text, from its facts
 * and the organiser's note. Pure: the same facts always give the same email. Built from the
 * radio-kit email blocks; every value from the database is escaped, every link and picture is
 * absolute to the site's origin.
 */
import { assertEmailSafe, button, card, escapeHtml, headerBand, progressBar, shell, statTiles, type EmailTheme } from '@sdarc/radio-kit/email';
import type { Delta, IssueFacts } from './facts.js';

/** The site's colours (apps/web/src/theme.css): navy band, brand blue accents. */
export const EMAIL_THEME: EmailTheme = {
  brand: '#0b2a4a',
  onBrand: '#ffffff',
  accent: '#1474c4',
  text: '#1f2937',
  muted: '#4b5563',
  page: '#f7f8fa',
  card: '#ffffff',
  track: '#e2e8f0',
};

export interface Club {
  name: string;
  /** A PNG or JPEG logo's address (site-relative) and its display size; none: the name as text. */
  logo?: { path: string; width: number; height: number };
}

export interface RenderedIssue {
  subject: string;
  html: string;
  text: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return { day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()]!, year: d.getUTCFullYear(), weekday: DAYS[d.getUTCDay()]! };
};

/** "1–7 March", or "29 March – 4 April" across two months, or with years across two years. */
export function dateRange(from: string, to: string): string {
  const a = parts(from);
  const b = parts(to);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} – ${b.day} ${b.month}`;
  return `${a.day}–${b.day} ${a.month}`;
}

/** "Sat 13 March". */
export const shortDate = (iso: string) => {
  const p = parts(iso.slice(0, 10));
  return `${p.weekday} ${p.day} ${p.month}`;
};

export function ordinal(n: number): string {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}

const fmt = (n: number) => n.toLocaleString('en-GB');

/** "▲ 12%", "▼ 3%", "same as last week", or "none last week". */
export function deltaNote(d: Delta): string {
  if (d.now === d.before) return 'same as last week';
  if (d.before === 0) return 'none last week';
  const pct = Math.round((Math.abs(d.now - d.before) / d.before) * 100);
  return `${d.now > d.before ? '▲' : '▼'} ${pct}%`;
}

export function subjectOf(facts: Pick<IssueFacts, 'from' | 'to' | 'wrapped'>): string {
  return facts.wrapped ? `Worked All this week: our ${facts.wrapped.year} on the air` : `Worked All this week: ${dateRange(facts.from, facts.to)}`;
}

/** One section: its HTML card and its plain-text lines. */
interface Section {
  emoji?: string;
  heading: string;
  html: string;
  text: string[];
}

/**
 * Renders an issue. `short` is the quiet-week issue (contracts/email.md "Quiet weeks"): the note,
 * Coming up, Results and the leaderboards only.
 */
export function renderIssue(facts: IssueFacts, note: string | null, club: Club, origin: string, opts: { short?: boolean } = {}): RenderedIssue {
  const t = EMAIL_THEME;
  const url = (path: string) => origin + (path.startsWith('/') ? path : `/${path}`);
  const e = escapeHtml;
  const a = (path: string, label: string) => `<a href="${e(url(path))}" style="color:${t.accent};">${e(label)}</a>`;
  const p = (inner: string) => `<p style="margin:0 0 8px 0;">${inner}</p>`;
  const more = (n: number, path: string) =>
    n > 0 ? { html: p(a(path, `and ${fmt(n)} more`)), text: [`- and ${fmt(n)} more <${url(path)}>`] } : { html: '', text: [] };
  const range = dateRange(facts.from, facts.to);
  const sections: Section[] = [];
  const short = !!opts.short;

  if (facts.wrapped && !short) {
    const w = facts.wrapped;
    sections.push({
      emoji: '🎉',
      heading: `Our ${w.year} on the air`,
      html:
        p(`The club's year on the air is out: who worked what, where and when in ${w.year}.`) +
        button({ href: url(w.path), label: `See our ${w.year}`, theme: t }),
      text: [`The club's year on the air is out: who worked what, where and when in ${w.year}.`, `<${url(w.path)}>`],
    });
  }
  if (note) {
    sections.push({
      heading: 'From the organiser',
      html: p(e(note).replace(/\n/g, '<br>')),
      text: note.split('\n'),
    });
  }
  const numbers = !short && facts.numbers;
  if (!short) {
    const m = facts.moves ?? [];
    for (const s of m) {
      const lines: string[] = [];
      if (s.leader) lines.push(`${s.leader} takes the lead`);
      for (const c of s.climbers) lines.push(`${c.callsign} up ${c.from - c.to} to ${ordinal(c.to)}`);
      const extra = more(s.more, s.path);
      sections.push({
        emoji: '📈',
        heading: `On the move: ${s.title}`,
        html: lines.map((l) => p(e(l))).join('') + extra.html,
        text: [...lines.map((l) => `- ${l}`), ...extra.text],
      });
    }
    if (facts.newOnBoard) {
      const n = facts.newOnBoard;
      const lines = n.items.map((i) => `${i.callsign}: ${i.label}`);
      const extra = more(n.more, n.path);
      sections.push({
        emoji: '🌍',
        heading: 'New on the board',
        html: lines.map((l) => p(e(l))).join('') + extra.html,
        text: [...lines.map((l) => `- ${l}`), ...extra.text],
      });
    }
    if (facts.catch) {
      const c = facts.catch;
      const line = `${c.callsign}: ${c.label}. ${c.holders === 1 ? 'Only 1 member has it.' : `Only ${fmt(c.holders)} members have it.`}`;
      sections.push({ emoji: '🎣', heading: 'Catch of the week', html: p(e(line)), text: [line] });
    }
    if (facts.welcome) {
      const w = facts.welcome;
      const line = `First uploads from ${w.callsigns.join(', ')}${w.more ? ` and ${fmt(w.more)} more` : ''}. Welcome aboard!`;
      sections.push({ emoji: '👋', heading: 'Welcome', html: p(e(line)), text: [line] });
    }
    if (facts.complete) {
      const c = facts.complete;
      const lines = c.items.map((i) => `${i.callsign} completed ${i.what}`);
      sections.push({
        emoji: '✅',
        heading: 'Set complete!',
        html: lines.map((l) => p(e(l)) + progressBar(100, t)).join('') + (c.more ? p(e(`and ${fmt(c.more)} more`)) : ''),
        text: [...lines.map((l) => `- ${l}`), ...(c.more ? [`- and ${fmt(c.more)} more`] : [])],
      });
    }
    if (facts.nearly) {
      const n = facts.nearly;
      const lines = n.items.map((i) => ({
        line: `${i.callsign}, ${i.target}: needs ${fmt(i.needed)}${i.missing.length ? `: ${i.missing.join(', ')}` : ''}`,
        pct: i.percent,
      }));
      sections.push({
        emoji: '🔜',
        heading: 'Nearly there',
        html: lines.map((l) => p(e(l.line)) + progressBar(l.pct, t)).join('') + (n.more ? p(e(`and ${fmt(n.more)} more`)) : ''),
        text: [...lines.map((l) => `- ${l.line}`), ...(n.more ? [`- and ${fmt(n.more)} more`] : [])],
      });
    }
  }
  if (facts.comingUp?.length) {
    const lines = facts.comingUp.map((c) => ({ line: `${shortDate(c.at)}: ${c.text}`, path: c.path }));
    sections.push({
      emoji: '📅',
      heading: 'Coming up',
      html: lines.map((l) => p(a(l.path, l.line))).join(''),
      text: lines.map((l) => `- ${l.line} <${url(l.path)}>`),
    });
  }
  for (const r of facts.results ?? []) {
    const lines = [...r.winners.map((w) => `${w.title}: ${w.callsign}`), ...r.fun.map((f) => `${f.title}: ${f.callsigns.join(', ')}`)];
    sections.push({
      emoji: '🏆',
      heading: `Results: ${r.title}`,
      html: lines.map((l) => p(e(l))).join('') + button({ href: url(r.path), label: 'See the results', theme: t }),
      text: [...lines.map((l) => `- ${l}`), `<${url(r.path)}>`],
    });
  }
  if (facts.leaderboards.length) {
    sections.push({
      heading: 'Leaderboards',
      html: facts.leaderboards.map((l) => button({ href: url(l.path), label: l.title, theme: t })).join(''),
      text: facts.leaderboards.map((l) => `- ${l.title} <${url(l.path)}>`),
    });
  }

  const footer = `Sent by ${club.name}'s Worked All site, ${origin}. You get this because you're on the club's mailing list.`;
  const header = headerBand({
    title: 'Worked All this week',
    subtitle: range,
    ...(club.logo ? { logo: { src: url(club.logo.path), width: club.logo.width, height: club.logo.height, alt: club.name } } : { name: club.name }),
    theme: t,
  });
  // Year on the Air leads; the note comes next; then the numbers; then the rest in order.
  const [lead, rest] = facts.wrapped && !short ? [sections.slice(0, 1), sections.slice(1)] : [[], sections];
  const noteFirst = note ? rest.slice(0, 1) : [];
  const after = note ? rest.slice(1) : rest;
  const numberTiles = numbers
    ? statTiles(
        [
          { figure: fmt(numbers.contacts.now), label: 'contacts', note: deltaNote(numbers.contacts) },
          {
            figure: fmt(numbers.uploaders.now),
            label: numbers.uploaders.now === 1 ? 'member uploaded' : 'members uploaded',
            note: deltaNote(numbers.uploaders),
          },
          { figure: fmt(numbers.uploads.now), label: numbers.uploads.now === 1 ? 'upload' : 'uploads', note: deltaNote(numbers.uploads) },
        ],
        t,
      )
    : '';
  const cardOf = (s: Section) => card({ ...(s.emoji ? { emoji: s.emoji } : {}), heading: s.heading, body: s.html, theme: t });
  const body = [
    header,
    ...lead.map(cardOf),
    ...noteFirst.map(cardOf),
    numberTiles,
    ...after.map(cardOf),
    `<tr><td class="wa-pad" style="padding:20px 8px;font-size:13px;line-height:18px;color:${t.muted};">${e(footer)}</td></tr>`,
  ]
    .filter(Boolean)
    .join('\n');
  const subject = subjectOf(facts);
  const html = shell({ title: subject, preheader: preheaderOf(facts, short), body, theme: t });
  assertEmailSafe(html);

  const textSection = (s: Section) => [s.heading.toUpperCase(), ...s.text, ''];
  const numbersText = numbers
    ? [
        'THE WEEK IN NUMBERS',
        `- ${fmt(numbers.contacts.now)} contacts (${deltaNote(numbers.contacts)}; ${fmt(numbers.contacts.before)} last week)`,
        `- ${fmt(numbers.uploaders.now)} members uploaded (${deltaNote(numbers.uploaders)}; ${fmt(numbers.uploaders.before)} last week)`,
        `- ${fmt(numbers.uploads.now)} uploads (${deltaNote(numbers.uploads)}; ${fmt(numbers.uploads.before)} last week)`,
        '',
      ]
    : [];
  const text = [
    `WORKED ALL THIS WEEK: ${range.toUpperCase()}`,
    club.name,
    '',
    ...lead.flatMap(textSection),
    ...noteFirst.flatMap(textSection),
    ...numbersText,
    ...after.flatMap(textSection),
    footer,
  ].join('\n');
  return { subject, html, text };
}

function preheaderOf(facts: IssueFacts, short: boolean): string {
  if (facts.wrapped && !short) return `Our ${facts.wrapped.year} on the air is out.`;
  if (facts.numbers && !short) return `${fmt(facts.numbers.contacts.now)} contacts from ${fmt(facts.numbers.uploaders.now)} members this week.`;
  return 'What is coming up and where the leaderboards stand.';
}

/** The test message (contracts/email.md "Test message"). */
export function renderTest(club: Club, origin: string, now: number): RenderedIssue {
  const t = EMAIL_THEME;
  const url = (path: string) => origin + path;
  const footer = `Sent by ${club.name}'s Worked All site, ${origin}. You get this because you're on the club's mailing list.`;
  const line = `This is a test from ${club.name}'s Worked All site. The newsletter goes out on Mondays at 07:00 UTC.`;
  const day = new Date(now * 1000).toISOString().slice(0, 10);
  const body = [
    headerBand({
      title: 'Worked All this week',
      subtitle: `This is a test (${shortDate(day)})`,
      ...(club.logo ? { logo: { src: url(club.logo.path), width: club.logo.width, height: club.logo.height, alt: club.name } } : { name: club.name }),
      theme: t,
    }),
    card({ heading: 'This is a test', body: `<p style="margin:0;">${escapeHtml(line)}</p>`, theme: t }),
    `<tr><td class="wa-pad" style="padding:20px 8px;font-size:13px;line-height:18px;color:${t.muted};">${escapeHtml(footer)}</td></tr>`,
  ].join('\n');
  const subject = 'Worked All this week: a test';
  const html = shell({ title: subject, preheader: line, body, theme: t });
  assertEmailSafe(html);
  return { subject, html, text: ['WORKED ALL THIS WEEK: THIS IS A TEST', club.name, '', line, '', footer].join('\n') };
}
