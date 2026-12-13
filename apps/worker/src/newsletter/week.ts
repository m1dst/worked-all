/**
 * 031 (research R4, R6): the newsletter's week and timetable. An issue covers one ISO week, Monday
 * 00:00 to Sunday 24:00 UTC. It is prepared on that Sunday at 20:00 (for the organisers' preview)
 * and gathered again and sent on the next Monday at 07:00, after the weekly rank snapshot.
 */
import { isoWeek } from '../public/snapshot.js';

const HOUR = 3600;
const DAY = 86_400;

/** Monday 00:00 UTC of the ISO week holding `now`. */
export function mondayOf(now: number): number {
  const day = Math.floor(now / DAY);
  const weekday = (new Date(day * DAY * 1000).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return (day - weekday) * DAY;
}

export const prepareAt = (monday: number) => monday + 6 * DAY + 20 * HOUR;
export const sendAt = (monday: number) => monday + 7 * DAY + 7 * HOUR;

/** The Monday of the current issue: this week's from its Sunday 20:00, last week's before then. */
export function issueMonday(now: number): number {
  const m = mondayOf(now);
  return now >= prepareAt(m) ? m : m - 7 * DAY;
}

/** "2027-W09". */
export const weekOf = (monday: number) => isoWeek(monday);

/** The week's first and last day, as ISO dates. */
export function weekRange(monday: number): { from: string; to: string } {
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  return { from: iso(monday), to: iso(monday + 6 * DAY) };
}

/** The job's next run: the earlier of the next Sunday 20:00 and the next Monday 07:00, strictly after `now`. */
export function nextNewsletterRun(now: number): number {
  const m = mondayOf(now);
  const times = [prepareAt(m - 7 * DAY), sendAt(m - 7 * DAY), prepareAt(m), sendAt(m), prepareAt(m + 7 * DAY)];
  return Math.min(...times.filter((t) => t > now));
}

/** The Monday 00:00 UTC of an ISO week ("2027-W09"), or null when it isn't one. */
export function mondayOfWeek(week: string): number | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!m) return null;
  const n = Number(m[2]);
  // 4 January is always in week 1.
  const monday = mondayOf(Date.UTC(Number(m[1]), 0, 4) / 1000) + (n - 1) * 7 * DAY;
  return n >= 1 && weekOf(monday) === week ? monday : null;
}
