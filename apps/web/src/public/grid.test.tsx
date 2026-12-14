/** The progress grid: a grid with a column per contact (thousands wide) shows one worked column. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressGrid, type GridData } from './grid.js';

const grid = (columns: string[]): GridData => ({
  board: 'year',
  columns,
  entities: [
    { id: 'G4OED', label: 'G4OED', done: true, worked: [columns[0] ?? ''] },
    { id: 'M1DST', label: 'M1DST', done: false, worked: [] },
  ],
  validSetSize: null,
  workedCount: 1,
  listable: false,
});

describe('ProgressGrid', () => {
  it('draws a column for each of a few combinations', () => {
    render(<ProgressGrid grid={grid(['20m', '40m'])} caption="Progress" />);
    const table = screen.getByRole('table', { name: /Progress/ });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getByText('G4OED, 20m: worked')).toBeTruthy();
  });

  it('shows one worked column when there would be a column per contact', () => {
    const many = Array.from({ length: 2513 }, (_, i) => `2026-01-14 · ${i}`);
    render(<ProgressGrid grid={grid(many)} caption="Progress" />);
    const table = screen.getByRole('table', { name: /Progress/ });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([expect.stringContaining('Entity'), 'Worked']);
    expect(within(table).getByText('G4OED: worked')).toBeTruthy();
    expect(within(table).getByText('M1DST: needed')).toBeTruthy();
  });
});
