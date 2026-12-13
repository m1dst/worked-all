/** 029 T037: the Help page explains Year on the Air: what it covers, who can see it, and how to make it private. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { Help } from './Help.js';

describe('Help: Year on the Air', () => {
  it('is listed on the page and says what it covers, who can see it and how to make it private', () => {
    render(
      <RouterProvider>
        <Help />
      </RouterProvider>,
    );
    expect(screen.getByRole('link', { name: 'Year on the Air' }).getAttribute('href')).toBe('#wrapped');
    const section = screen.getByRole('region', { name: 'Year on the Air' });
    expect(section.textContent).toMatch(/contacts that counted in the club's schemes/);
    expect(section.textContent).toMatch(/anyone with the link can see it/);
    expect(section.textContent).toMatch(/choose Private under Year on the Air/);
    expect(section.querySelector('a[href="/account"]')).toBeTruthy();
  });
});
