/**
 * 027 (T019, T021; research R4): opens the chosen file as a picture, the right way up (a phone's
 * orientation flag is applied, then dropped with everything else when the picture is re-drawn).
 */
import { MAX_FILE_BYTES } from './limits.js';

export const TOO_LARGE = 'This file is larger than 25 MB. Choose a smaller photo.';
export const UNREADABLE = "This file couldn't be opened as a picture. Choose a photo (PNG, JPEG or WebP).";

export async function loadPhoto(file: Blob): Promise<ImageBitmap> {
  if (file.size > MAX_FILE_BYTES) throw new Error(TOO_LARGE);
  if (file.type === 'image/svg+xml') throw new Error(UNREADABLE);
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(UNREADABLE);
  }
}
