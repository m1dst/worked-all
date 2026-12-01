/** Every registered descriptor (used by validation, schema generation and coverage tests). */
import { DEFAULT_DIMENSIONS } from './dimensions.js';
import { FIELDS } from './fields.js';
import { OPERATORS } from './operators.js';
import { PATTERNS } from './patterns.js';
import type { Descriptor } from './registry.js';

export function allDescriptors(): readonly Descriptor[] {
  return [...Object.values(FIELDS), ...Object.values(OPERATORS), ...Object.values(PATTERNS), ...Object.values(DEFAULT_DIMENSIONS)];
}
