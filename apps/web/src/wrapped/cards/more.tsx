/** 029 (spec US2 cards 4–14): the cards after the rhythm and before the summary. */
import { Link } from '@sdarc/radio-kit/web';
import { PERSONALITIES, type MemberYear } from '@worked-all/rules-engine';
import { CountryName, Flag } from '../../frame/Flag.js';
import { CountUp, fmt } from '../count-up.js';
import type { Card } from '../Player.js';
import { Arc, Badge, Confetti, Donut, topShares, WorldDots } from './charts.js';

const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const pct = (n: number, total: number) => `${Math.round((n / (total || 1)) * 100)}%`;
const Line = ({ text }: { text: string | undefined }) => (text ? <p className="wrap-line">{text}</p> : null);
const ORDINAL = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

export function bands(m: MemberYear): Card | null {
  const b = m.bands;
  if (!b) return null;
  const total = b.share.reduce((s, [, n]) => s + n, 0);
  return {
    id: 'bands',
    theme: 4,
    title: b.top,
    body: (
      <>
        <p className="wrap-lead">was your top band, out of {plural(b.count, 'band')}</p>
        <Donut parts={topShares(b.share)} />
        <ul className="wrap-legend" aria-hidden="true">
          {topShares(b.share).map(([band], i) => (
            <li key={band} data-i={i}>
              <span className={`wrap-key wrap-slice--${i + 1}`} />
              {band}
            </li>
          ))}
        </ul>
        <table className="visually-hidden">
          <caption>Contacts per band</caption>
          <tbody>
            {b.share.map(([band, n]) => (
              <tr key={band}>
                <th scope="row">{band}</th>
                <td>{fmt(n)}</td>
                <td>{pct(n, total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {b.newBands && <p className="wrap-line">New this year: {b.newBands.join(', ')}</p>}
        <Line text={m.lines.bands} />
      </>
    ),
  };
}

export function modes(m: MemberYear): Card | null {
  const md = m.modes;
  if (!md) return null;
  const g = md.groups;
  const rows: [string, number][] = [
    ['CW', g.cw],
    ['Phone', g.phone],
    ['Digital', g.digital],
    ['Other', g.other],
  ];
  return {
    id: 'modes',
    theme: 5,
    title: md.top,
    body: (
      <>
        <p className="wrap-lead">was your top mode</p>
        <ul className="wrap-split">
          {rows
            .filter(([, n], i) => i < 3 || n > 0)
            .map(([label, n], i) => (
              <li key={label} data-i={i}>
                <span className="wrap-split-label">
                  {label} {pct(n, m.contacts)}
                </span>
                <svg className="wrap-split-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <rect className="wrap-split-track" width="100" height="6" rx="3" />
                  <rect className="wrap-split-fill" width={Math.round((n / (m.contacts || 1)) * 100)} height="6" rx="3" />
                </svg>
              </li>
            ))}
        </ul>
        {md.newModes && <p className="wrap-line">New this year: {md.newModes.join(', ')}</p>}
        <Line text={m.lines.modes} />
      </>
    ),
  };
}

export function world(m: MemberYear): Card | null {
  const w = m.world;
  if (!w) return null;
  return {
    id: 'world',
    theme: 6,
    headline: plural(w.countries, 'country', 'countries'),
    title: (
      <>
        <CountUp value={w.countries} /> {w.countries === 1 ? 'country' : 'countries'}
      </>
    ),
    body: (
      <>
        <WorldDots points={w.points} />
        <p className="wrap-lead">
          {plural(w.continents.length, 'continent')} · {plural(w.zones, 'CQ zone')}
        </p>
        {w.allContinents && <p className="wrap-pill">Worked all continents</p>}
        <ol className="wrap-top" aria-label="Your top countries">
          {w.top.map((t, i) => (
            <li key={t.prefix} data-i={Math.min(i, 11)}>
              <CountryName name={t.name} flag={t.flag} /> <span className="wrap-top-n">{fmt(t.n)}</span>
            </li>
          ))}
        </ol>
        <Line text={m.lines.world} />
      </>
    ),
  };
}

export function newForYou(m: MemberYear): Card | null {
  const n = m.newForYou;
  if (!n) return null;
  const parts = [
    n.countries.length ? plural(n.countries.length, 'new country', 'new countries') : null,
    n.zones.length ? plural(n.zones.length, 'new CQ zone') : null,
    n.grids ? plural(n.grids, 'new square') : null,
  ].filter((p): p is string => p !== null);
  const points = (m.world?.points ?? []).filter(([p]) => n.countries.includes(p));
  return {
    id: 'newForYou',
    theme: 7,
    title: 'New for you',
    body: (
      <>
        {points.length > 0 && <WorldDots points={points} />}
        <ul className="wrap-facts">
          {parts.map((p, i) => (
            <li key={p} data-i={i}>
              {p}
            </li>
          ))}
        </ul>
        <Line text={m.lines.newForYou} />
      </>
    ),
  };
}

export function furthest(m: MemberYear): Card | null {
  const f = m.furthest;
  if (!f) return null;
  return {
    id: 'furthest',
    theme: 8,
    headline: `${fmt(f.km)} km`,
    title: (
      <>
        <CountUp value={f.km} /> km
      </>
    ),
    body: (
      <>
        <Arc />
        <p className="wrap-lead">That's {fmt(Math.round(f.km * 0.621371))} miles, your furthest contact</p>
        <p className="wrap-line">
          {f.call} on {f.band}
        </p>
        {f.kmPerWatt !== undefined && <p className="wrap-line">Your best: {fmt(f.kmPerWatt)} km per watt</p>}
        <Line text={m.lines.furthest} />
      </>
    ),
  };
}

export function rarest(m: MemberYear): Card | null {
  const r = m.rarest;
  if (!r) return null;
  const point = m.world?.points.find(([p]) => p === r.prefix);
  return {
    id: 'rarest',
    theme: 9,
    headline: r.name,
    title: 'Your rarest catch',
    body: (
      <>
        {point && <WorldDots points={[point]} spotlight={r.prefix} />}
        <p className="wrap-lead wrap-country wrap-drop">
          <Flag code={r.flag} />
          {r.name}
        </p>
        <Line text={m.lines.rarest} />
      </>
    ),
  };
}

export function buddy(m: MemberYear): Card | null {
  const b = m.buddy;
  if (!b) return null;
  return {
    id: 'buddy',
    theme: 10,
    headline: `${b.call} × ${b.n}`,
    title: 'Your QSO buddy',
    body: (
      <>
        <p className="wrap-buddy" aria-hidden="true">
          <span className="wrap-buddy-me">{m.callsign}</span>
          <span className="wrap-buddy-link" />
          <span className="wrap-buddy-them">{b.call}</span>
        </p>
        <p className="wrap-lead">
          {b.call}: {plural(b.n, 'contact')}
        </p>
        {b.clubMembersWorked > 0 && <p className="wrap-line">{plural(b.clubMembersWorked, 'club member')} worked</p>}
        <Line text={m.lines.buddy} />
      </>
    ),
  };
}

export function grids(m: MemberYear): Card | null {
  const g = m.grids;
  if (!g) return null;
  return {
    id: 'grids',
    theme: 11,
    headline: plural(g.count, 'square'),
    title: (
      <>
        <CountUp value={g.count} /> {g.count === 1 ? 'square' : 'squares'}
      </>
    ),
    body: (
      <>
        <ul className="wrap-squares" aria-label="Your squares">
          {g.squares.map((s, i) => (
            <li key={s} data-i={i % 10}>
              {s}
            </li>
          ))}
        </ul>
        {g.count > g.squares.length && <p className="wrap-line">and {plural(g.count - g.squares.length, 'more')}</p>}
        <Line text={m.lines.grids} />
      </>
    ),
  };
}

export function outdoors(m: MemberYear): Card | null {
  const o = m.outdoors;
  if (!o) return null;
  const facts: [number, string, string][] = [
    [o.pota, 'POTA park', 'POTA parks'],
    [o.sota, 'SOTA summit', 'SOTA summits'],
    [o.wwff, 'WWFF reserve', 'WWFF reserves'],
    [o.iota, 'IOTA island', 'IOTA islands'],
    [o.satellite, 'satellite contact', 'satellite contacts'],
  ];
  return {
    id: 'outdoors',
    theme: 12,
    title: 'Out and about',
    body: (
      <>
        <svg className="wrap-outdoors" viewBox="0 0 200 70" aria-hidden="true" focusable="false">
          <path className="wrap-hill" d="M0 70 L50 20 L90 60 L130 30 L200 70Z" />
          <circle className="wrap-sat" cx="170" cy="14" r="5" />
          <path className="wrap-sat-wing" d="M156 14h8M176 14h8" />
        </svg>
        <ul className="wrap-facts">
          {facts
            .filter(([n]) => n > 0)
            .map(([n, one, many], i) => (
              <li key={one} data-i={i}>
                {plural(n, one, many)}
              </li>
            ))}
        </ul>
        <Line text={m.lines.outdoors} />
      </>
    ),
  };
}

export function schemes(m: MemberYear): Card | null {
  const s = m.schemes;
  if (!s?.length) return null;
  return {
    id: 'schemes',
    theme: 13,
    title: 'Your schemes',
    body: (
      <>
        <Confetti />
        <ul className="wrap-schemes">
          {s.map((x, i) => (
            <li key={x.contest} data-i={Math.min(i, 11)}>
              <Link to={`/contests/${x.contest}/results`}>{x.title}</Link>
              {x.place !== undefined && <span className="wrap-medal">{ORDINAL(x.place)}</span>}
              {x.award && <span>{x.award}</span>}
              {x.fun.length > 0 && <span>Fun awards: {x.fun.join(', ')}</span>}
              {x.certificates > 0 && <span>{plural(x.certificates, 'certificate')}</span>}
            </li>
          ))}
        </ul>
        <Line text={m.lines.schemes} />
      </>
    ),
  };
}

export function personality(m: MemberYear): Card {
  const p = PERSONALITIES.find((x) => x.id === m.personality.id) ?? PERSONALITIES[PERSONALITIES.length - 1]!;
  return {
    id: 'personality',
    theme: 14,
    title: p.name,
    body: (
      <>
        <p className="wrap-lead">Your on-air personality</p>
        <Badge id={p.id} />
        <p className="wrap-line">{p.description}</p>
      </>
    ),
  };
}
