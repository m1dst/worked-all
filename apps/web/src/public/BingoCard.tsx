/**
 * A Callsign Bingo card (011, research R7/R11): a table with Row and Column headers. Publicly a
 * marked square shows its target and band only; on the entrant's own card, the marking contact too.
 * Each cell's state is in words ("✓ …", "needed", "Free"); colour only reinforces it.
 */

export interface CardMark {
  band: string;
  call?: string;
  at?: string;
}

export interface CardData {
  size: number;
  squares: { row: number; column: number; target: string; label: string; free: boolean; marked: CardMark | null }[];
  lines: { kind: 'row' | 'column' | 'diagonal'; index: number }[];
  fullHouse: boolean;
}

export function lineText(l: CardData['lines'][number]): string {
  if (l.kind === 'diagonal') return l.index === 1 ? 'the diagonal from top left' : 'the diagonal from top right';
  return `${l.kind === 'row' ? 'Row' : 'Column'} ${l.index}`;
}

/** "2027-06-01T10:00:00Z" → "1 Jun 2027 10:00". */
function when(iso: string): string {
  const d = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function cellText(s: CardData['squares'][number]): string {
  if (s.free) return 'Free';
  if (!s.marked) return `${s.label} needed`;
  if (s.marked.call && s.marked.at) return `✓ ${s.label}: ${s.marked.call}, ${when(s.marked.at)} UTC, ${s.marked.band}`;
  return `✓ ${s.label}, ${s.marked.band}`;
}

export function BingoCard({ card, caption }: { card: CardData; caption: string }) {
  const rows = Array.from({ length: card.size }, (_, r) => card.squares.filter((s) => s.row === r + 1));
  const cols = Array.from({ length: card.size }, (_, c) => c + 1);
  return (
    <section aria-label={caption}>
      {/* A focusable, named region so the keyboard can scroll it sideways on a phone (WCAG 2.1.1). */}
      <div className="table-wrap" role="region" aria-label={`${caption}, scrollable`} tabIndex={0}>
        <table className="table bingo">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <td />
              {cols.map((c) => (
                <th key={c} scope="col">
                  Column {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th scope="row">Row {r + 1}</th>
                {row.map((s) => (
                  <td key={`${s.row}-${s.column}`} className={s.free ? 'bingo__free' : s.marked ? 'bingo__marked' : 'bingo__needed'}>
                    {cellText(s)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>{card.lines.length ? `Lines: ${card.lines.map(lineText).join(', ')}.` : 'No lines yet.'}</p>
      {card.fullHouse && (
        <p>
          <strong>Full house!</strong>
        </p>
      )}
    </section>
  );
}
