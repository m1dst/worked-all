# Quickstart: validating Log Upload and Multi-Contest Scoring (005)

## Prerequisites

- **As 004's quickstart:** Node ≥ 22.12, upper-case `L:\` paths on Windows, the local radio-kit
  beside the repository, and `npx playwright install chromium` once.
- **Local site:** `npm run dev -- --setup-only`, then register WAE 2027 and load the test lists
  (004 quickstart scenario 3).
- **Fixture logs:** synthetic, under `apps/worker/test/fixtures/logs/`, never real entrants' logs.
  `g4oed-1200.adi` mixes European, non-European, duplicate and out-of-period contacts;
  `big-20000.adi` is generated with `npx tsx scripts/make-test-log.ts --count 20000`.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | radio-kit imports protocol; Worker batch/finish/job/rescore integration; property test (incremental = rebuild, ≥ 200 runs, SC-002); preview = server (SC-003); privacy scan (SC-009) |
| `npm run test:e2e` | Upload journeys at desktop and phone widths, accessibility checks (SC-010), resume after a dropped connection |
| `npm run bench` | Batch, finish and job steps ≤ 8 ms CPU and ≤ 20/45 queries including a cold start (SC-006); a busy day's rows written (SC-007); the re-score capacity (SC-005) |
| `npm run bench:preview` | 20,000 contacts previewed in < 10 s at 4× CPU slowdown (SC-001) |
| `npm run scoring -- rebuild --all` | Byte-identical to stored results (SC-008) |

## Scenarios

1. **Upload and preview (US1).** Sign in as G4OED, open `/upload` and choose `g4oed-1200.adi`.
   - The WAE 2027 card shows new credits, with examples and reasons (outside dates, not in Europe,
     duplicate).
   - Uploading shows progress and a confirmed result equal to the preview.
2. **Idempotence and resume (US1 AS4–AS5).**
   - Upload the same file again: "No new contacts".
   - In DevTools, go offline after two batches, then "Try again": only the missing batches are
     sent.
3. **Automatic entry and declarations (US1 AS7–AS8).**
   - A member who hasn't entered uploads, and is entered with the first-upload time set.
   - For a contest with a power category, the page asks first; without a choice, contacts are
     held.
4. **Replace (US3).**
   - Upload `g4oed-1200.adi`, then `g4oed-1180.adi` as replace for WAE 2027.
   - The preview warns that 20 will be removed, and the score updates after "Updating your score…".
5. **Custom values and hand entry (US4).**
   - With the Counties test contest registered, fill in two counties in the preview and upload.
   - Add a contact at `/contacts/new`.
6. **Re-scoring (US2).**
   - Import a newer synthetic country file with `npm run refdata -- country import`.
   - Run `npm run scoring -- step --max 100`. The R9X contacts are re-scored and the changelog
     says how many entrants changed.
   - `npm run scoring -- rebuild wae-2027` prints "identical".
7. **Explanations (US5).** Open "My contacts" for WAE 2027 and filter to not counted; each contact
   has a reason.

Record the evidence in `checklists/requirements.md`.
