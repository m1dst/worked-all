# Quickstart: checking Year on the Air motion and music

## Prerequisites

- **Local site and data:** a local site with 029's 2026 edition published. Use the e2e fixture, or
  `npm run admin -- wrapped 2026 publish --reason "local check"` on local data.
- **Port:** the War Machines dev server may hold port 8788, so use `WA_E2E_PORT=8790` for e2e.
- **The track:** kept on your own computer, outside the repository
  (never commit it).

## 1. Put the music on the local site

```sh
npm run admin -- wrapped music set "<path to the track, outside the repository>" \
  --title "Life Is Inevitable" --artist Cloudsystem --licence "Pixabay Content Licence"
# Preview: 16 chunks, 18 rows. Then the same with --reason "local check".
npm run admin -- wrapped music show   # expects "Check: OK"
```

## 2. Watch a story

Open `/wrapped/2026/<callsign>`:

- **No sound yet:** nothing plays, and "Music on" shows in the top bar.
- **First press:** press → (or tap the right half). The next card arrives with its transition, and
  the music fades in.
- **Every card:** each has its own entrance, and nothing is still moving after 3 s.
- **Going back:** press ← and the transition mirrors the forward one.
- **Fast moves:** hold → down. Every card shows, nothing queues, and focus lands on each heading.
- **The end:** the summary plays the finale once, and the music fades out. Go back and forward:
  there's no second finale.
- **Mute:** press "Music off", then reload. It stays off and nothing downloads (Network tab).
- **Hidden tab:** switch away and the music pauses; switch back and it carries on.
- **Club story:** open `/wrapped/2026`. The club cards have transitions, and the members card has
  the finale.

## 3. Reduced motion

Turn on the OS setting "reduce motion", or use DevTools › Rendering ›
`prefers-reduced-motion: reduce`. Step through the story: cards change at once, nothing moves, and
the music still works.

## 4. Automatic checks

```sh
npm test                                   # worker, admin, web tests incl. music and motion
npm run typecheck && npm run lint && npm run format:check
npm run build && npx tsx scripts/check-bundle.ts   # main chunk ≤ 150 KB; note the story chunk's size
WA_E2E_PORT=8790 npm run test:e2e            # the WHOLE suite, incl. wrapped.spec
git diff main -- apps/web/src/wrapped/share.ts      # expect no output (SC-007)
```

Expected results:

- **Every card:** reduced motion gives zero running animations, and axe and reflow pass.
- **Other pages:** the track is never requested from the home page.
- **Sound button:** it works by keyboard.

## 5. The live site (after merge, with the owner's approval)

Uploading the track is a live write:

```sh
npm run admin -- wrapped music set "<track>" --title … --artist … --licence … --env remote          # preview
npm run admin -- wrapped music set "<track>" … --env remote --reason "Year on the Air soundtrack"   # only when approved
```

Then open the live story on a phone and check steps 2 and 3.
