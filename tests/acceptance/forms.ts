/**
 * 019 (FR-006; research R4): the six forms of AC8's manual pass, and how to make each show an
 * error with synthetic input. `provoke` leaves the page showing the error (or in the middle of
 * showing it); the checklist sweep then checks it is announced.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { Setup } from './views.js';

export interface Form {
  name: string;
  path(s: Setup): string;
  signedIn: boolean;
  provoke(page: Page, dir: string): Promise<void>;
}

const submit = (page: Page) => page.locator('main form [type="submit"]').first().click({ timeout: 15_000 });

export const FORMS: readonly Form[] = [
  { name: 'Register', path: () => '/register', signedIn: false, provoke: submit },
  { name: 'Sign in', path: () => '/signin', signedIn: false, provoke: submit },
  { name: 'Recover your key', path: () => '/recover', signedIn: false, provoke: submit },
  { name: 'Add a contact', path: () => '/contacts/new', signedIn: true, provoke: submit },
  {
    name: 'Upload a log',
    path: () => '/upload',
    signedIn: true,
    provoke: async (page, dir) => {
      const file = join(dir, 'not-a-log.adi');
      writeFileSync(file, 'This is not an ADIF log.\n');
      await page.locator('#log-file').setInputFiles(file);
    },
  },
  {
    name: 'Enter a contest',
    path: (s) => `/contests/${s.contest}/enter`,
    signedIn: true,
    provoke: async (page) => {
      // The server refusing (a synthetic error envelope) is the error an entrant can meet here.
      await page.route(/\/api\/v1\/contests\/[^/]+\/entr/, (route) =>
        route.request().method() === 'GET'
          ? route.fallback()
          : route.fulfill({
              status: 409,
              contentType: 'application/json',
              body: JSON.stringify({ error: { code: 'CONFLICT', message: 'Synthetic refusal for the accessibility check.' } }),
            }),
      );
      // Enter, Save or (for someone already entered) Withdraw: whichever the page offers first.
      await page.locator('main button.btn').first().click({ timeout: 15_000 });
    },
  },
];
