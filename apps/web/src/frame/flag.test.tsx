/** 028 T011: the flag beside a country name or callsign is decoration only. */
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Flag } from './Flag.js';

describe('Flag', () => {
  it('is a fixed-size picture from the site, with no text alternative', () => {
    const { container } = render(<Flag code="gb-sct" />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/flags/gb-sct.png');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('width')).toBe('16');
    expect(img.getAttribute('height')).toBe('12');
    expect(img.className).toBe('flag');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
  });

  it('is skipped by screen readers: beside a name, only the name is read', () => {
    const { getByText } = render(
      <span>
        <Flag code="fr" />
        France
      </span>,
    );
    expect(getByText('France').textContent).toBe('France');
    expect(getByText('France').querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('renders nothing for a code that is not a flag code', () => {
    for (const code of ['', 'GB', '../x', 'gb-sct.png', 'a']) expect(render(<Flag code={code} />).container.innerHTML).toBe('');
  });
});
