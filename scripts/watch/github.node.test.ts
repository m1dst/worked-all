/** 015 T016: the GitHub client's requests, against a recording fetch (no network). */
import { describe, expect, it } from 'vitest';
import { GitHubRefused, githubTracker } from './github.js';

const TOKEN = 'ghs_secret_token_value';

function recorder(responses: { status: number; json?: unknown }[]) {
  const seen: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    seen.push({ method: init.method!, url, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined });
    const r = responses.shift() ?? { status: 200, json: {} };
    return new Response(r.status === 204 ? null : JSON.stringify(r.json ?? {}), { status: r.status });
  }) as unknown as typeof fetch;
  return { f, seen };
}

describe('githubTracker', () => {
  it('finds the open notice by its first line, ignoring pull requests and other issues', async () => {
    const { f, seen } = recorder([
      {
        status: 200,
        json: [
          { number: 3, body: 'something else' },
          { number: 4, body: '<!-- worked-all-watch:notice -->\nx', pull_request: {} },
          { number: 5, body: '<!-- worked-all-watch:notice -->\n<!-- codes: a -->' },
        ],
      },
    ]);
    const t = githubTracker({ repository: 'club/worked-all', token: TOKEN, fetch: f });
    expect(await t.findOpen('<!-- worked-all-watch:notice -->')).toEqual({ number: 5, body: '<!-- worked-all-watch:notice -->\n<!-- codes: a -->' });
    expect(seen[0]!.method).toBe('GET');
    expect(seen[0]!.url).toBe('https://api.github.com/repos/club/worked-all/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100&page=1');
    expect(seen[0]!.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28' });
  });

  it('creates, edits, comments, closes and keeps the workflow alive with the documented calls', async () => {
    const { f, seen } = recorder([{ status: 201, json: { number: 9 } }, { status: 200 }, { status: 201 }, { status: 200 }, { status: 204 }]);
    const t = githubTracker({ repository: 'club/worked-all', token: TOKEN, fetch: f });
    expect(await t.create('T', 'B')).toBe(9);
    await t.edit(9, 'T2', 'B2');
    await t.comment(9, 'C');
    await t.close(9);
    await t.keepalive('watch.yml');
    expect(seen.map((s) => `${s.method} ${s.url.replace('https://api.github.com/repos/club/worked-all', '')}`)).toEqual([
      'POST /issues',
      'PATCH /issues/9',
      'POST /issues/9/comments',
      'PATCH /issues/9',
      'PUT /actions/workflows/watch.yml/enable',
    ]);
    expect(seen.map((s) => s.body)).toEqual([
      { title: 'T', body: 'B' },
      { title: 'T2', body: 'B2' },
      { body: 'C' },
      { state: 'closed', state_reason: 'completed' },
      undefined,
    ]);
  });

  it('turns a refusal into GitHubRefused, without the token or the response in the message', async () => {
    const { f } = recorder([{ status: 403, json: { message: `Resource not accessible by integration ${TOKEN}` } }]);
    const t = githubTracker({ repository: 'club/worked-all', token: TOKEN, fetch: f });
    const e = await t.comment(1, 'x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubRefused);
    expect((e as Error).message).toBe('GitHub refused POST /issues/1/comments: HTTP 403');
    expect((e as Error).message).not.toContain(TOKEN);
  });

  it('refuses a repository that is not owner/name', () => {
    expect(() => githubTracker({ repository: 'https://github.com/x', token: TOKEN })).toThrow(GitHubRefused);
  });
});
