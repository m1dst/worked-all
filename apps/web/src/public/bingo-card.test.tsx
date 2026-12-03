/** 011 T028: the Bingo card table, public and own, its lines and the full house. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BingoCard, type CardData } from './BingoCard.js';

const TARGETS = ['A', 'B', 'C', 'D', 'FREE', 'F', 'G', 'H', 'I'];
const card = (marks: Record<string, CardData['squares'][number]['marked']>, extra: Partial<CardData> = {}): CardData => ({
  size: 3,
  squares: TARGETS.map((t, i) => ({
    row: Math.floor(i / 3) + 1,
    column: (i % 3) + 1,
    target: t,
    label: t === 'FREE' ? 'Free' : t,
    free: t === 'FREE',
    marked: marks[t] ?? null,
  })),
  lines: [],
  fullHouse: false,
  ...extra,
});

describe('BingoCard', () => {
  it('is a table with Row and Column headers in a labelled, scrollable region', () => {
    render(<BingoCard card={card({})} caption="G4OED's Bingo card" />);
    const region = screen.getByRole('region', { name: "G4OED's Bingo card, scrollable" });
    expect(region.getAttribute('tabindex')).toBe('0');
    const table = within(region).getByRole('table', { name: "G4OED's Bingo card" });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Column 1', 'Column 2', 'Column 3']);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(['Row 1', 'Row 2', 'Row 3']);
    expect(within(table).getByText('Free')).toBeTruthy();
    expect(within(table).getByText('A needed')).toBeTruthy();
    expect(screen.getByText('No lines yet.')).toBeTruthy();
  });

  it('public: a marked square shows "✓ <target>, <band>" only', () => {
    render(<BingoCard card={card({ A: { band: '20m' } })} caption="Card" />);
    expect(screen.getByText('✓ A, 20m')).toBeTruthy();
  });

  it('own: a marked square shows the contact: "✓ <target>: <call>, <time> UTC, <band>"', () => {
    render(<BingoCard card={card({ A: { band: '20m', call: 'AA1ABC', at: '2027-06-01T10:00:00Z' } })} caption="Card" />);
    expect(screen.getByText('✓ A: AA1ABC, 1 Jun 2027 10:00 UTC, 20m')).toBeTruthy();
  });

  it('lists lines in words, and says "Full house!"', () => {
    const { unmount } = render(
      <BingoCard
        card={card(
          {},
          {
            lines: [
              { kind: 'row', index: 1 },
              { kind: 'column', index: 3 },
              { kind: 'diagonal', index: 2 },
            ],
          },
        )}
        caption="Card"
      />,
    );
    expect(screen.getByText('Lines: Row 1, Column 3, the diagonal from top right.')).toBeTruthy();
    expect(screen.queryByText('Full house!')).toBeNull();
    unmount();
    render(<BingoCard card={card({}, { fullHouse: true, lines: [{ kind: 'row', index: 1 }] })} caption="Card" />);
    expect(screen.getByText('Full house!')).toBeTruthy();
  });
});
