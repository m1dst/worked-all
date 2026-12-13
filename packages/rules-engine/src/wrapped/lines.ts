/**
 * 029 (data-model.md "Playful lines"): one line per card, chosen by fixed conditions on the card's
 * figures. Lines are kind, never mock the member, and never speak of days on air, streaks or quiet
 * months (FR-002a): the site holds only the contacts that could count in the club's schemes.
 */
import { thousands } from '../fun/kinds.js';
import type { MemberYear, WrappedPeriod } from './types.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EARTH_KM = 40_075;
const n = (x: number) => thousands(x);

export function linesFor(m: MemberYear, period: WrappedPeriod): Record<string, string> {
  const lines: Record<string, string> = {};
  const c = m.contacts;
  const hours = (period.to - period.from) / 3600;

  if (c >= hours) lines.big = "That's more than one an hour, all year.";
  else if (c >= 365) lines.big = `That's one every ${n(Math.round(hours / c))} hours.`;
  else lines.big = 'Every one of them counted.';

  const busiest = m.rhythm.months[m.rhythm.top - 1] ?? 0;
  if (c > 0) lines.rhythm = `${MONTHS[m.rhythm.top - 1]} was your busiest month, with ${n(busiest)} ${busiest === 1 ? 'contact' : 'contacts'}.`;

  if (m.bands) {
    if (m.bands.count >= 6) lines.bands = `A real band hopper: ${m.bands.count} bands.`;
    else if (m.bands.count === 1) lines.bands = `All on ${m.bands.top}. Loyal!`;
    else lines.bands = `${m.bands.top} was your favourite band.`;
  }

  if (m.modes) {
    const g = m.modes.groups;
    if (g.cw * 2 > c) lines.modes = 'Dit-dah! Over half your contacts were in CW.';
    else if (g.digital * 2 > c) lines.modes = 'The computers did the talking: mostly digital.';
    else if (g.phone * 2 > c) lines.modes = 'You let your voice do the work.';
    else lines.modes = 'A bit of everything.';
  }

  if (m.world) {
    if (m.world.allContinents) lines.world = 'Every continent. The whole world heard you.';
    else if (m.world.countries >= 50) lines.world = `${m.world.countries} countries. No passport needed.`;
    else if (m.world.countries === 1) lines.world = 'One country, and every contact a good one.';
    else lines.world = `${m.world.countries} countries, all from your radio.`;
  }

  if (m.newForYou) {
    const k = m.newForYou.countries.length;
    lines.newForYou = k > 0 ? `${k} ${k === 1 ? 'country' : 'countries'} you'd never worked before on the site.` : 'New places for your log.';
  }

  if (m.furthest) {
    const pct = Math.round((m.furthest.km / EARTH_KM) * 100);
    lines.furthest = pct >= 1 ? `That's ${pct}% of the way round the world.` : 'Every kilometre counts.';
  }

  if (m.rarest) lines.rarest = m.rarest.members ? `Only ${m.rarest.members} club members worked it.` : 'No one else in the club worked it this year.';

  if (m.buddy) lines.buddy = `You worked ${m.buddy.call} ${m.buddy.n} times. Old friends!`;

  if (m.grids) lines.grids = m.grids.count === 1 ? 'One square, well worked.' : `${n(m.grids.count)} squares on the map.`;

  if (m.outdoors) lines.outdoors = m.outdoors.satellite > 0 ? 'Out and about, and up into space.' : 'Out and about, on the air.';

  if (m.schemes) lines.schemes = 'Well played.';

  return lines;
}
