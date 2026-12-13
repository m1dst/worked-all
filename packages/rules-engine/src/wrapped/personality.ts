/**
 * 029 (data-model.md "Personality"): the member's on-air personality, by fixed rules in order; the
 * first that matches wins, so the same figures always give the same personality.
 */
import type { MemberYear, PersonalityId } from './types.js';

export const PERSONALITIES: readonly { id: PersonalityId; name: string; description: string }[] = [
  { id: 'dx-hunter', name: 'The DX Hunter', description: 'Far-off stations are your favourite catch, and you went a long way to find them.' },
  {
    id: 'park-hunter',
    name: 'The Park Hunter',
    description: 'Parks, summits and nature reserves: you sought out the people operating from the great outdoors.',
  },
  { id: 'band-hopper', name: 'The Band Hopper', description: 'Why stay on one band when there are so many? You tried them all.' },
  { id: 'collector', name: 'The Collector', description: 'Squares and countries, one after another: you love filling in the map.' },
  { id: 'ragchewer', name: 'The Ragchewer', description: 'A good chat on the microphone, with friends you came back to again and again.' },
  { id: 'key-pounder', name: 'The Key Pounder', description: 'Dits and dahs are your language: most of your contacts were in CW.' },
  { id: 'data-whizz', name: 'The Data Whizz', description: 'Your computer and your radio make a great team: most of your contacts were digital.' },
  { id: 'all-rounder', name: 'The All-Rounder', description: 'A bit of everything, and a part of everything the club did.' },
];

/** `outsideHome`: contacts with a worked station outside the member's own continent. */
export function personalityOf(m: MemberYear, outsideHome: number): PersonalityId {
  const n = m.contacts;
  if (n === 0) return 'all-rounder';
  const countries = m.world?.countries ?? 0;
  const g = m.modes?.groups ?? { cw: 0, phone: 0, digital: 0, other: 0 };
  const refs = (m.outdoors?.pota ?? 0) + (m.outdoors?.sota ?? 0) + (m.outdoors?.wwff ?? 0);
  if (outsideHome / n >= 0.5 && countries >= 25) return 'dx-hunter';
  if (refs >= 20) return 'park-hunter';
  if ((m.bands?.count ?? 0) >= 6) return 'band-hopper';
  if ((m.grids?.count ?? 0) >= 100 || countries >= 50) return 'collector';
  if (g.phone / n >= 0.6 && (m.buddy?.n ?? 0) >= 5) return 'ragchewer';
  if (g.cw / n >= 0.6) return 'key-pounder';
  if (g.digital / n >= 0.6) return 'data-whizz';
  return 'all-rounder';
}
