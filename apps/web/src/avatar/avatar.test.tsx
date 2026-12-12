/** 027 T014: an entrant's avatar: their approved photo, or their callsign badge. */
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar, avatarUrl } from './Avatar.js';

describe('Avatar', () => {
  it('shows the callsign badge when there is no approved photo, hidden from screen readers', () => {
    const { container } = render(<Avatar callsign="EA8/M0ABC/P" size="small" version={null} />);
    const el = container.firstElementChild!;
    expect(el.textContent).toBe('ABC');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.className).toMatch(/^avatar avatar--small avatar--[a-z]+$/);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the photo at the right size from the versioned address, lazily, with an empty alt', () => {
    const { container } = render(<Avatar callsign="M0ABC/P" size="large" version={812} />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/api/v1/avatars/M0ABC%2FP?v=812&size=large');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('96');
    expect(img.getAttribute('height')).toBe('96');
    expect(img.getAttribute('aria-hidden')).toBe('true');
    expect(img.className).toBe('avatar avatar--large avatar--photo');
  });

  it('falls back to the badge when the photo fails to load, never a broken image', () => {
    const { container } = render(<Avatar callsign="G0TST" size="small" version={3} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('TST');
  });

  it('builds addresses with only the encoded callsign and numbers', () => {
    expect(avatarUrl('G0TST', 7, 'small')).toBe('/api/v1/avatars/G0TST?v=7&size=small');
    expect(avatarUrl('"><script>', 7, 'small')).toBe('/api/v1/avatars/%22%3E%3Cscript%3E?v=7&size=small');
  });
});
