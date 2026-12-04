/**
 * 015 (contracts/watch-cli.md "IssueTracker"; research R1, R7): the season watch's issues in the
 * club's own repository, through GitHub's REST API with the workflow run's GITHUB_TOKEN. Only the
 * watch's own issues are touched: found by their marker, created by github-actions[bot].
 */
export interface Issue {
  number: number;
  body: string;
}

export interface IssueTracker {
  /** The open issue whose body starts with `marker`, or null. */
  findOpen(marker: string): Promise<Issue | null>;
  create(title: string, body: string): Promise<number>;
  edit(number: number, title: string, body: string): Promise<void>;
  comment(number: number, body: string): Promise<void>;
  close(number: number): Promise<void>;
  /** Re-enables the workflow so a quiet repository's schedule isn't switched off (research R7). */
  keepalive(workflowFile: string): Promise<void>;
}

export class GitHubRefused extends Error {}

const API = 'https://api.github.com';
const BOT = 'github-actions[bot]';

export function githubTracker(o: { repository: string; token: string; fetch?: typeof fetch; creator?: string }): IssueTracker {
  if (!/^[\w.-]+\/[\w.-]+$/.test(o.repository)) throw new GitHubRefused(`"${o.repository}" isn't an owner/name repository`);
  const f = o.fetch ?? fetch;
  const call = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const res = await f(`${API}/repos/${o.repository}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${o.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'worked-all-season-watch',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    // The message names the call and the status only: never the token or the response body.
    if (!res.ok) throw new GitHubRefused(`GitHub refused ${method} ${path.replace(/\?.*$/, '')}: HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  };
  return {
    async findOpen(marker) {
      const creator = encodeURIComponent(o.creator ?? BOT);
      for (let page = 1; page <= 5; page++) {
        const issues = (await call('GET', `/issues?state=open&creator=${creator}&per_page=100&page=${page}`)) as {
          number: number;
          body: string | null;
          pull_request?: unknown;
        }[];
        const hit = issues.find((i) => !i.pull_request && (i.body ?? '').split('\n')[0] === marker);
        if (hit) return { number: hit.number, body: hit.body ?? '' };
        if (issues.length < 100) break;
      }
      return null;
    },
    async create(title, body) {
      return ((await call('POST', '/issues', { title, body })) as { number: number }).number;
    },
    async edit(number, title, body) {
      await call('PATCH', `/issues/${number}`, { title, body });
    },
    async comment(number, body) {
      await call('POST', `/issues/${number}/comments`, { body });
    },
    async close(number) {
      await call('PATCH', `/issues/${number}`, { state: 'closed', state_reason: 'completed' });
    },
    async keepalive(workflowFile) {
      await call('PUT', `/actions/workflows/${encodeURIComponent(workflowFile)}/enable`);
    },
  };
}
