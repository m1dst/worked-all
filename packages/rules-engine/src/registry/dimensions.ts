/**
 * Classifications ("dimensions") with built-in defaults (research R5, decision D10). A document's
 * `dimensions` may override a default or add new ones; every mapping is total via `else`.
 */
import type { Scalar } from '../schema/types.js';
import type { DimensionDescriptor } from './registry.js';

export const DEFAULT_DIMENSIONS: Record<string, DimensionDescriptor> = {
  modeGroup: {
    kind: 'dimension',
    name: 'modeGroup',
    label: 'mode group',
    of: 'mode',
    map: {
      VOICE: ['SSB', 'USB', 'LSB', 'AM', 'FM', 'DIGITALVOICE', 'DMR', 'DSTAR', 'C4FM', 'FREEDV', 'M17'],
      CW: ['CW'],
    },
    else: 'DATA',
  },
  bandGroup: {
    kind: 'dimension',
    name: 'bandGroup',
    label: 'band group',
    of: 'band',
    map: {
      'LF/MF': ['2190m', '630m', '560m', '160m'],
      HF: ['80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m'],
      VHF: ['8m', '6m', '5m', '4m', '2m', '1.25m'],
      UHF: ['70cm', '33cm', '23cm'],
    },
    else: 'SHF',
  },
};

const GROUP_LABELS: Record<string, string> = { VOICE: 'Voice', DATA: 'Data' };

/** Value names shown to entrants (e.g. "VOICE" → "Voice"; others unchanged). */
export function groupLabel(value: string): string {
  return GROUP_LABELS[value] ?? value;
}

export function classify(d: Pick<DimensionDescriptor, 'map' | 'else'>, value: Scalar | undefined): string | undefined {
  if (value === undefined) return undefined;
  for (const [group, members] of Object.entries(d.map)) if (members.includes(value)) return group;
  return d.else;
}
