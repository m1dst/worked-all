# CLI contract: Year on the Air music

These commands run in local Node over D1 through the admin context (`--env local` by default, and
`--env remote` for the live site), beside 029's `wrapped <year>` commands. Against the live site,
`set` and `clear` with `--reason` are live writes and need the owner's approval each time.

## `npm run admin -- wrapped music set <file> --title <t> --artist <a> --licence <l> [--reason <r>]`

The command first checks the input, and stops with exit 2 and a plain message if any check fails:

- the file exists and is 1 to 2,000,000 bytes;
- its type is sniffed from the first bytes (`ID3` or an MP3 frame sync, `OggS`, `RIFF…WAVE`, or
  `ftyp` at offset 4) and must be one of `audio/mpeg`, `audio/ogg`, `audio/wav` or `audio/mp4`;
- the title, artist and licence are each 1–120 characters after trimming.

**Without `--reason`**, it prints this and writes nothing:

```text
Would set the Year on the Air music: "Life Is Inevitable" by Cloudsystem (Pixabay Content Licence)
audio/mpeg, 1,519,000 bytes, 16 chunks, sha256 3f2a…
Writes 18 rows (16 chunks, the setting, the audit). Add --reason "…" to write.
```

**With `--reason`**, one batch does all of this:

1. deletes every `soundtrack_chunks` row;
2. inserts the chunks;
3. upserts the `wrapped.music` setting with a new version;
4. writes a `wrapped.music_set` audit row;
5. records the rows written against the daily budget, as other admin writes do.

It then prints `Set. Stories now play "<title>" (version <v>).` The command stops before writing if
today's write allowance wouldn't cover it (exit 4, as `activity backfill`).

## `npm run admin -- wrapped music show`

This prints the title, artist, licence, type, size, chunks, sha256, version (as a date) and URL,
or `No music set: stories play silently, with no sound button.` It checks that the chunks add up
to the stated size and match the sha256, and prints `Check: OK` or what's wrong.

## `npm run admin -- wrapped music clear [--reason <r>]`

**Without `--reason`**, it previews what would be removed.

**With `--reason`**, one batch deletes the chunks and the setting and writes a
`wrapped.music_clear` audit row. If nothing is set, it says so and exits 0.

## Help

`scripts/admin/help.ts` lists the three commands under the `wrapped` group:

- `music set <file> --title --artist --licence`: The music for Year on the Air stories (up to 2 MB:
  MP3, Ogg, WAV or M4A).
- `music show`
- `music clear`

The help marks `set` and `clear` as writes (`dispatch.ts`: writes when `--reason` is given).
