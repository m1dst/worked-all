/**
 * Is radio-kit installed? (009 FR-015; research R9.) Checked by setup, deploy and doctor before
 * anything imports the kit, so a missing kit gives a plain message instead of a module error.
 * Imports nothing from the kit.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT_GUIDE = 'docs/INSTALL.md#radio-kit-access';
export const KIT_MISSING = `radio-kit isn't installed: see ${KIT_GUIDE}`;

export function kitInstalled(root = fileURLToPath(new URL('../../', import.meta.url))): boolean {
  return existsSync(join(root, 'node_modules', '@sdarc', 'radio-kit', 'package.json'));
}

/** Prints the message and returns exit code 1 when the kit is missing; null when it is there. */
export function kitMissingExit(print: (line: string) => void = console.error): 1 | null {
  if (kitInstalled()) return null;
  print(`✗ ${KIT_MISSING}`);
  return 1;
}
