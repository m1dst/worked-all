/**
 * A line diff by longest common subsequence (moved from 008's `contest amend`, 010 R6): used for
 * the rules-text differences of an amendment and of the playground's comparison. On a tie, a
 * removal comes before an addition.
 */
export interface DiffLine {
  op: ' ' | '-' | '+';
  text: string;
}

export function diffLines(a: readonly string[], b: readonly string[]): DiffLine[] {
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      out.push({ op: ' ', text: a[i]! });
      i++;
      j++;
    } else if (j < m && (i === n || lcs[i]![j + 1]! > lcs[i + 1]![j]!)) out.push({ op: '+', text: b[j++]! });
    else out.push({ op: '-', text: a[i++]! });
  }
  return out;
}

/** Changed lines only, as "- text" and "+ text", without blank changes (008's format). */
export function lineDiff(a: readonly string[], b: readonly string[]): string[] {
  return diffLines(a, b)
    .filter((l) => l.op !== ' ' && l.text.trim() !== '')
    .map((l) => `${l.op} ${l.text}`);
}
