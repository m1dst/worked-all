/**
 * 016 T021 (FR-019; research R12): how many contacts to send per upload request. The server takes
 * at most `recordsPerBatch` contacts and `MAX_BATCH_BODY_BYTES` per request; with every optional
 * field filled, 125 contacts can pass the byte limit, so the size shrinks until the largest request
 * fits. It is decided before the first request, so the import's `batchCount` never changes.
 */

/** The server's limit (apps/worker/src/scoring/limits.ts MAX_BATCH_BODY_BYTES; a test keeps them equal). */
export const MAX_BATCH_BODY_BYTES = 128 * 1024;

/** Room for the request's other parts: token, indexes, mode, up to 20 scopes and the file name. */
const ENVELOPE_BYTES = 4 * 1024;

const encoder = new TextEncoder();

/** The largest batch size, at most `perBatch`, whose every request stays within `maxBytes`. */
export function batchSizeFor(records: readonly unknown[], perBatch: number, maxBytes: number = MAX_BATCH_BODY_BYTES): number {
  const budget = maxBytes - ENVELOPE_BYTES;
  // Each record's JSON plus its comma, as `JSON.stringify` writes the array.
  const sizes = records.map((r) => encoder.encode(JSON.stringify(r)).length + 1);
  const largest = (size: number): number => {
    let max = 0;
    for (let i = 0; i < sizes.length; i += size) {
      let sum = 2;
      for (let j = i; j < Math.min(i + size, sizes.length); j++) sum += sizes[j]!;
      if (sum > max) max = sum;
    }
    return max;
  };
  let size = Math.max(1, perBatch);
  for (let worst = largest(size); size > 1 && worst > budget; worst = largest(size))
    size = Math.max(1, Math.min(size - 1, Math.floor((size * budget) / worst)));
  return size;
}
