# Quickstart: checking the weekly newsletter

## 1. Automated checks

```sh
npm run typecheck && npm run lint && npm run format:check
npm test                                   # engine, Worker, CLI and web (from PowerShell on Windows)
npm run build                              # main bundle ≤ 150 KB gzipped
WA_E2E_PORT=8790 npx playwright test       # whole e2e suite, including tests/e2e/newsletter.spec.ts
```

The Worker tests cover: settings and their audit rows (no address in any audit row); the job's
timetable and steps (Sunday 20:00 prepare, Monday 07:00 re-gather and send, a held issue not sent,
one retry then `failed` with a notice and a digest line); the send guard (two Send nows, one send);
each section against the site's own figures (SC-002); the rendered HTML's rules (no SVG, absolute
links, escaped values, under 100 KB); quiet weeks; the read budget for 300 members (SC-003); and
that no entrant email address is stored anywhere (SC-004). The `EMAIL` binding is a test double that
records what it was asked to send.

## 2. A week on a rehearsal installation (SC-002)

1. `npm run rehearse` and upload a few synthetic logs across the week (test clock).
2. On the Organiser page, set the list address to a test address and Send test.
3. Move the clock to Sunday 20:00 UTC and let the job run: the issue is `prepared`.
4. Open the preview and check every figure and name against the site's own pages: Activity (the
   week in numbers), the leaderboards' movement, recent activity, Nearly there, the results.
5. Write a note; the preview shows it at once.
6. Move the clock to Monday 07:00 UTC: the issue is `sent`, once.

## 3. Mail clients (FR-005c, before release)

Use "Send me a copy" (to your own verified organiser address) and forward or open it in each client,
in light and dark mode, on a phone and a computer. Record the results here.

| Client | Light | Dark | Notes |
|---|---|---|---|
| Gmail, web | | | |
| Gmail, Android/iOS app | | | |
| Outlook.com (also Hotmail) | | | |
| Outlook, Windows desktop | | | |
| Yahoo Mail | | | |
| Apple Mail (macOS, iOS) | | | |

Check: one centred column, the header band and logo, stat tiles, cards with their coloured edge,
progress bars, buttons (VML in Outlook on Windows), readable with pictures off, nothing clipped in
Gmail.

## 4. Groups.io (before switching it on live)

Follow the setup guide in `docs/OPERATIONS.md` (research R12) against a test group first: verify the
posting address without anything reaching members, subscribe the From address, and check the
message arrives with its design and Groups.io's footer.

## 5. Live switch-on (each step needs the owner's OK)

1. Deploy (merging deploys; migration 0021 is applied by the deploy).
2. Verify the club's list address with Cloudflare, following the guide.
3. Set the list address on the Organiser page and Send test.
4. Watch the first Sunday's preview, then Monday's send.
