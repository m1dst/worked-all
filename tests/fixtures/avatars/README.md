# Avatar test pictures (027)

Synthetic drawings (sky, a cartoon face, a red marker in the top-left corner), encoded by
Chromium's canvas. Rebuild them all with `npx tsx tests/fixtures/avatars/make-fixtures.ts`, which
also writes `fixtures.ts` (base64, for unit tests). No photo of a person is used.

| File | Purpose |
|---|---|
| `large.*`, `small.*` | Good renditions (256 × 256, 64 × 64) as the editor sends them, cleaned with `stripMetadata`. |
| `wide.jpg` | A 1600 × 900 picture to open, zoom, move and turn in the editor. |
| `rotated-exif.jpg` | Stored 1600 × 900 with EXIF orientation 6 (shows as portrait), a camera, a date and a GPS position. |
| `exif-gps.jpg` | A good rendition with an EXIF block (camera, date, GPS) added: refused. |
| `text.png` | A good rendition with a `tEXt` chunk added: refused. |
| `animated.png` | A good rendition with an `acTL` (APNG) chunk added: refused. |
| `trailing.jpg` | A good rendition with bytes after the end: refused. |
| `profile.webp` | Chromium's WebP before cleaning (it embeds an sRGB profile): refused. |
| `size-255.png` | A valid 255 × 256 picture: refused for its size. |
| `too-big.png` | A valid 256 × 256 picture of 65,880 bytes: refused for its byte size. |
| `drawing.svg`, `page.html`, `document.pdf`, `picture.gif` | Not raster pictures: refused. |
