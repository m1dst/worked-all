/**
 * ADR-0036: email through Resend's API when RESEND_API_KEY is set; the `send_email` binding
 * otherwise. The key and the address never appear in an outcome's code.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { emailAvailable, mailer, RESEND_URL, resendMailer, sendEmail } from '../../src/organisers/email.js';

const KEY = 're_test_key_not_real';

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

afterEach(() => vi.unstubAllGlobals());

describe('resendMailer', () => {
  it('posts one message with the key, a quoted display name, text and HTML', async () => {
    const { f, calls } = fakeFetch(200, { id: 'abc' });
    await resendMailer(KEY, f).send({
      to: 'list@groups.example',
      from: { email: 'host@club.example', name: 'Club "X" Worked All' },
      subject: 'Week 9',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(RESEND_URL);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      from: '"Club X Worked All" <host@club.example>',
      to: ['list@groups.example'],
      subject: 'Week 9',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
  });

  it('sends a plain From as given, and no html when there is none', async () => {
    const { f, calls } = fakeFetch(200, {});
    await resendMailer(KEY, f).send({ to: 'a@b.example', from: 'host@club.example', subject: 's', text: 't' });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ from: 'host@club.example', to: ['a@b.example'], subject: 's', text: 't' });
  });

  it("throws with Resend's error name, or the status, and nothing else", async () => {
    const refused = fakeFetch(403, { name: 'validation_error', message: 'The club.example domain is not verified for a@b.example' });
    await expect(resendMailer(KEY, refused.f).send({ to: 'a@b.example', from: 'host@club.example', subject: 's', text: 't' })).rejects.toMatchObject({
      code: 'validation_error',
      message: 'validation_error',
    });
    const down = fakeFetch(502, '<html>bad gateway</html>');
    await expect(resendMailer(KEY, down.f).send({ to: 'a@b.example', from: 'host@club.example', subject: 's', text: 't' })).rejects.toMatchObject({
      code: 'http_502',
    });
  });
});

describe('choosing the mailer', () => {
  const binding = { send: vi.fn(async () => ({})) };

  it('is available with a sender and either Resend or the binding', () => {
    expect(emailAvailable({ ORGANISER_EMAIL_FROM: 'host@club.example' })).toBe(false);
    expect(emailAvailable({ RESEND_API_KEY: KEY })).toBe(false);
    expect(emailAvailable({ RESEND_API_KEY: KEY, ORGANISER_EMAIL_FROM: 'host@club.example' })).toBe(true);
    expect(emailAvailable({ EMAIL: binding, ORGANISER_EMAIL_FROM: 'host@club.example' })).toBe(true);
  });

  it('prefers Resend when its key is set', () => {
    expect(mailer({ EMAIL: binding })).toBe(binding);
    expect(mailer({ EMAIL: binding, RESEND_API_KEY: KEY })).not.toBe(binding);
    expect(mailer({})).toBeNull();
  });

  it('sendEmail goes through Resend and reports a refusal as failed with its code', async () => {
    const { f, calls } = fakeFetch(422, { name: 'validation_error' });
    vi.stubGlobal('fetch', f);
    const env = { RESEND_API_KEY: KEY, ORGANISER_EMAIL_FROM: 'host@club.example' } as WorkerEnv;
    expect(await sendEmail(env, { to: 'list@groups.example', subject: 's', text: 't', fromName: 'Club Worked All' })).toEqual({
      status: 'failed',
      code: 'validation_error',
    });
    expect(calls).toHaveLength(1);
    expect(binding.send).not.toHaveBeenCalled();
  });
});
