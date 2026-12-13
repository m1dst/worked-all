# Data model: Year on the Air motion and music

## Migration `0019_soundtrack.sql`

This migration is forward-only. To roll back, restore the D1 backup taken before applying it. The
table is new and older Workers never read it, so leaving it in place after a code rollback is
harmless. The `wrapped.music` setting row is ignored by older Workers.

```sql
CREATE TABLE soundtrack_chunks (
  seq   INTEGER PRIMARY KEY CHECK (seq BETWEEN 0 AND 20),
  bytes BLOB    NOT NULL CHECK (length(bytes) BETWEEN 1 AND 98304)
);
```

- `seq` runs from 0 to `chunks − 1`, with no gaps.
- Every chunk except the last is exactly 98,304 bytes, so the byte offset of `seq` is
  `seq × 98,304`.
- At most 21 chunks fit under 2,000,000 bytes (2,000,000 / 98,304 = 20.3).

## Setting `wrapped.music` (row in `settings`)

`value_json`:

| Field | Type | Rule |
|---|---|---|
| `version` | integer | unix seconds of the upload, strictly greater than the previous version |
| `type` | string | one of `audio/mpeg`, `audio/ogg`, `audio/wav`, `audio/mp4` (sniffed, R14) |
| `size` | integer | 1–2,000,000 bytes, equal to the sum of the chunk lengths |
| `chunks` | integer | `ceil(size / 98,304)` |
| `sha256` | string | 64 lowercase hex characters, of the whole file |
| `title` | string | 1–120 characters, trimmed |
| `artist` | string | 1–120 characters, trimmed |
| `licence` | string | 1–120 characters, trimmed (e.g. "Pixabay Content Licence") |

Invariants:

- The setting row and the chunks are written and deleted in one batch.
- If the setting is absent, there is no music, whatever the chunks hold.
- When the Worker reads the setting, it checks the fields again. If they are invalid, it treats
  the track as not set and logs `wrapped.music_invalid`.

**Exposed in `config`** (the everyday settings read already loads all rows):

```ts
music: { url: `/api/v1/wrapped/music?v=${version}`, title, artist, licence } | null
```

## Audit actions

| Action | Actor | Target | Detail |
|---|---|---|---|
| `wrapped.music_set` | the admin context's actor, as other commands | `"<title> by <artist>"` | `{ size, type, sha256, chunks, reason }` |
| `wrapped.music_clear` | as above | the title that was set | `{ reason }` |

## Browser state (not stored on the server)

| State | Where | Values |
|---|---|---|
| Music choice | `localStorage['wa.wrapped.music']` | `'on'` \| `'off'`; missing means on (R8) |
| Sound state | the controller in `sound.ts`, shown as `data-sound` on the player | see below |
| Finale played | a ref in `Player`, one per story mount | boolean |
| Ghost card | `Player` state | the leaving card, its transition and direction, or null |

Sound states:

```text
none      no soundtrack set: no button, nothing loaded
off       visitor's choice is off: nothing loaded until they press the button
idle      loading or loaded, waiting for the first gesture
playing   gain fading in or at its level
paused    tab hidden (resumes on visible)
ended     faded out at the last card (button shows "Music off"; a press plays again)
blocked   play() rejected; the next button press tries again
error     the track failed to load or decode: button shows "Music unavailable"
```

Transitions:

- `idle → playing` on the first gesture;
- `playing ⇄ off` on the button;
- `playing → paused → playing` on visibility;
- `playing → ended` on the last card;
- `ended → playing` on the button;
- any state → `error` on a media error.

## Card motion (static, in `motion.ts`)

```ts
type Transition = 'zoom' | 'sweep' | 'wipe' | 'flip' | 'rise' | 'slide';
const TRANSITION: Record<string, Transition>; // card id → transition (research R5); default 'slide'
const FINALE = new Set(['summary', 'members']);
lonBucket(lon: number): number; // 0–23, floor((lon + 180) / 15), clamped
```
