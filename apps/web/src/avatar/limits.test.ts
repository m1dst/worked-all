import { describe, expect, it } from 'vitest';
import * as server from '../../../worker/src/avatars/limits.js';
import * as page from './limits.js';

describe('avatar limits', () => {
  it("are the server's", () => {
    expect({ LARGE: page.LARGE, SMALL: page.SMALL, MAX_BODY: page.MAX_BODY, SAVES_PER_DAY: page.SAVES_PER_DAY }).toEqual({ ...server });
  });
});
