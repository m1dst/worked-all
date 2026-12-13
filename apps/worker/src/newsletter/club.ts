/**
 * 031: the club as the email shows it: its name, and its logo when it is a PNG or JPEG (WebP is left
 * out: Outlook on Windows doesn't show it), fitted into the header band.
 */
import { fitSize, imageSize } from '@sdarc/radio-kit/email';
import { loadClubLogo, loadSettings } from '../settings.js';
import type { Club } from './render.js';

export const LOGO_BOX = { width: 200, height: 48 };

export async function loadEmailClub(db: D1Database): Promise<Club> {
  const [settings, logo] = await Promise.all([loadSettings(db), loadClubLogo(db)]);
  const club: Club = { name: settings.clubName };
  if (logo && logo.check.type !== 'image/webp') {
    const size = imageSize(logo.check.bytes);
    if (size) club.logo = { path: `/api/v1/club/logo?v=${logo.version}`, ...fitSize(size, LOGO_BOX) };
  }
  return club;
}
