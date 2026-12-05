/** 021: tooltips (adapted from War Machines): described for screen readers, shown on hover, focus or tap, closed by Escape. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ColumnHeader, Explained } from './InfoTip.js';

describe('tooltips', () => {
  it('describe their host for screen readers without opening anything', () => {
    render(
      <Explained label="status" info="Open means taking logs.">
        Status
      </Explained>,
    );
    const btn = screen.getByRole('button', { name: 'About status' });
    const tip = document.getElementById(btn.getAttribute('aria-describedby')!)!;
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toBe('Open means taking logs.');
  });

  it('open on hover over the host and on tap, and Escape closes a tapped one', async () => {
    const user = userEvent.setup();
    render(
      <Explained label="status" info="Open means taking logs.">
        Status
      </Explained>,
    );
    const host = screen.getByText('Status').closest('[data-tip-host]')!;
    const tipRoot = host.querySelector('.infotip')!;
    fireEvent.mouseEnter(host);
    expect(tipRoot.className).toContain('infotip--open');
    fireEvent.mouseLeave(host);
    expect(tipRoot.className).not.toContain('infotip--open');
    await user.click(screen.getByRole('button', { name: 'About status' }));
    expect(tipRoot.className).toContain('infotip--open');
    await user.keyboard('{Escape}');
    expect(tipRoot.className).not.toContain('infotip--open');
  });

  it('a column heading keeps its plain name, and a sort button stays usable', async () => {
    const user = userEvent.setup();
    let sorted = 0;
    render(
      <table>
        <thead>
          <tr>
            <ColumnHeader label="Rank" info="The place on this table.">
              <button type="button" className="sort" onClick={() => sorted++}>
                Rank
              </button>
            </ColumnHeader>
          </tr>
        </thead>
      </table>,
    );
    expect(screen.getByRole('columnheader', { name: 'Rank' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rank' }));
    expect(sorted).toBe(1);
  });
});
