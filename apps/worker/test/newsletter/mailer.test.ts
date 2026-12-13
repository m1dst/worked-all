/** 031 T006 (research R1): one email with HTML and text, through the organiser-email binding. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { sendEmail } from '../../src/organisers/email.js';
import { recordingMailer } from './helpers.js';

const withMail = (m: ReturnType<typeof recordingMailer>) => ({ ...env, ...m.env }) as unknown as WorkerEnv;

describe('sendEmail', () => {
  it('sends the HTML and the text together, from the club name', async () => {
    const m = recordingMailer();
    expect(await sendEmail(withMail(m), { to: 'list@groups.example', subject: 'S', text: 'T', html: '<p>H</p>', fromName: 'Our club Worked All' })).toEqual({
      status: 'ok',
    });
    expect(m.sent).toEqual([
      { to: 'list@groups.example', from: { email: 'worked-all@club.example', name: 'Our club Worked All' }, subject: 'S', text: 'T', html: '<p>H</p>' },
    ]);
  });

  it('reads an unverified address as unverified, and other errors as failed, never throwing', async () => {
    expect(await sendEmail(withMail(recordingMailer({ refuse: ['list@groups.example'] })), { to: 'list@groups.example', subject: 'S', text: 'T' })).toEqual({
      status: 'unverified',
      code: 'E_RECIPIENT_PLAN_RESTRICTED',
    });
    expect(await sendEmail(withMail(recordingMailer({ failing: 1 })), { to: 'list@groups.example', subject: 'S', text: 'T' })).toEqual({
      status: 'failed',
      code: 'E_INTERNAL_SERVER_ERROR',
    });
  });

  it('says email isn’t set up without the binding', async () => {
    expect(await sendEmail({ ...env, EMAIL: undefined } as unknown as WorkerEnv, { to: 'a@b.example', subject: 'S', text: 'T' })).toEqual({
      status: 'failed',
      code: 'not_set_up',
    });
  });
});
