/** 015 T015: an in-memory IssueTracker for tests. Records every call; holds issues and comments. */
import type { IssueTracker } from './github.js';

export interface FakeIssue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  comments: string[];
}

export interface FakeTracker extends IssueTracker {
  issues: FakeIssue[];
  calls: string[];
  /** Makes the next call of this kind fail as GitHub would. */
  failNext?: string | undefined;
}

export function fakeTracker(): FakeTracker {
  const t: FakeTracker = {
    issues: [],
    calls: [],
    async findOpen(marker) {
      t.calls.push('findOpen');
      const i = t.issues.find((x) => x.state === 'open' && x.body.split('\n')[0] === marker);
      return i ? { number: i.number, body: i.body } : null;
    },
    async create(title, body) {
      t.calls.push('create');
      await refuse('create');
      const number = t.issues.length + 1;
      t.issues.push({ number, title, body, state: 'open', comments: [] });
      return number;
    },
    async edit(number, title, body) {
      t.calls.push('edit');
      Object.assign(get(number), { title, body });
    },
    async comment(number, body) {
      t.calls.push('comment');
      get(number).comments.push(body);
    },
    async close(number) {
      t.calls.push('close');
      get(number).state = 'closed';
    },
    async keepalive() {
      t.calls.push('keepalive');
      await refuse('keepalive');
    },
  };
  const get = (n: number) => {
    const i = t.issues.find((x) => x.number === n);
    if (!i) throw new Error(`no issue ${n}`);
    return i;
  };
  const refuse = async (kind: string) => {
    if (t.failNext === kind) {
      t.failNext = undefined;
      const { GitHubRefused } = await import('./github.js');
      throw new GitHubRefused(`GitHub refused ${kind}: HTTP 403`);
    }
  };
  return t;
}
