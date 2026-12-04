# Quickstart: validating the DXCC reference corpus

From the kit (`L:\Projects\Radio\SDARC\radio-kit`), in PowerShell.

1. **The test** (synthetic fixture always; the real file when present):

   ```text
   npx vitest run --project pure src/dxcc/corpus.test.ts
   ```

   Expected: 100% agreement on both; the real run has at least 2,000 calls; the self-check names a
   corrupted alias.

2. **The command against the real file:**

   ```text
   npm run corpus -- --cty .cache/cty.dat
   ```

   Expected: `version VER20261130`, the counts, `agreement: N/N (100%)`, exit 0. `git status`
   shows no new file.

3. **The benchmark:**

   ```text
   npm run bench
   ```

   Expected: load and 500-lookup medians printed against 001's targets and Worked All's budget.

4. **Records:** `docs/corpus/cty-VER20261130.md` holds counts only. `git ls-files | grep cty.dat`
   lists only `fixtures/cty/*.dat` in the kit, and nothing in Worked All.

5. **Nothing else changed:** kit `npm test`, `npm run typecheck`, `npm run lint`; Worked All
   `npm test` (golden and real-data tests included) and `npm run acceptance -- --no-browser`.
