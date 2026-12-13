/** 029 T030 (US4, contracts/ui.md "Account page"): the member's Year on the Air choice. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { fakeApi } from '../test-api.js';
import { YearOnTheAirChoice } from './Choice.js';

describe('the account page section', () => {
  it('shows the choice, saves a new one, and links the years showing', async () => {
    const { calls } = fakeApi({ 'POST /me/wrapped': (b) => ({ json: b }) });
    render(
      <RouterProvider>
        <YearOnTheAirChoice callsign="G4OED" wrapped={{ choice: 'public', years: [2025, 2026] }} />
      </RouterProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Year on the Air' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Public/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('radio', { name: /Private/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Don't make one/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ choice: 'none' });
    expect(screen.getByRole('link', { name: 'Your 2026 on the air' }).getAttribute('href')).toBe('/wrapped/2026/G4OED');
    expect(screen.getByRole('link', { name: 'Your 2025 on the air' })).toBeTruthy();
  });

  it('says when there is no story yet', () => {
    fakeApi({});
    render(
      <RouterProvider>
        <YearOnTheAirChoice callsign="G4OED" wrapped={{ choice: 'private', years: [] }} />
      </RouterProvider>,
    );
    expect(screen.getByText(/no Year on the Air for you yet/)).toBeTruthy();
  });
});
