/**
 * Named callsign patterns for the `matches` operator (ADR-0004). Documents name a pattern; they
 * never supply an expression. Each implementation is a reviewed, bounded test.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { PatternDescriptor } from './registry.js';

const segments = (call: string) => call.toUpperCase().split('/');

export const PATTERNS: Record<string, PatternDescriptor> = {
  specialEventCall: {
    kind: 'pattern',
    name: 'specialEventCall',
    describe: 'is a UK special-event callsign (GB followed by a digit)',
    examples: ['GB2RS', 'GB60ATG'],
    test: (call) => /^GB\d[A-Z0-9]{0,8}$/.test(baseCallsign(call) ?? ''),
  },
  portable: { kind: 'pattern', name: 'portable', describe: 'is signed /P (portable)', test: (call) => segments(call).includes('P') },
  mobile: { kind: 'pattern', name: 'mobile', describe: 'is signed /M (mobile)', test: (call) => segments(call).includes('M') },
  maritimeMobile: { kind: 'pattern', name: 'maritimeMobile', describe: 'is signed /MM (maritime mobile)', test: (call) => segments(call).includes('MM') },
  regionalSecondaryLocator: {
    kind: 'pattern',
    name: 'regionalSecondaryLocator',
    describe: 'uses a UK regional secondary locator (such as MW, GM or 2I)',
    test: (call) => /^[GM2][DIJMUW]\d/.test(baseCallsign(call) ?? ''),
  },
};
