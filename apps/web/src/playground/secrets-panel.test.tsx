/** 023 T042: the playground's secrets panel checks a pasted file against the document, period by period, in words. */
import { fireEvent, render, screen } from '@testing-library/react';
import { secretFingerprint, type Contest, type SecretScope } from '@worked-all/rules-engine';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SecretsPanel, useSecrets, type SecretsState } from './SecretsPanel.js';

const SCOPE: SecretScope = {
  scope: 'jan',
  salt: '0123456789abcdef0123456789abcdef',
  rules: [{ when: { hour: { eq: 9 } }, times: 2, label: 'Nine', description: '09:00 UTC' }],
};

async function contest(): Promise<Contest> {
  return {
    schema: 'worked-all/contest@1',
    id: 'secret-test',
    title: 'Secret test',
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-02-01T00:00:00Z',
      uploadsCloseAt: '2027-02-05T00:00:00Z',
      segments: [{ id: 'jan', title: 'January', start: '2027-01-01T00:00:00Z', end: '2027-02-01T00:00:00Z' }],
    },
    entry: { entrants: 'anyone' },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity'],
    points: { value: 1 },
    aggregate: { kind: 'sum' },
    secretBonuses: { multipliers: [2, 3], commitments: [{ scope: 'jan', fingerprint: await secretFingerprint('secret-test', SCOPE) }] },
    leaderboards: [{ id: 'overall', title: 'Overall' }],
  };
}

function Harness({ c, seen }: { c: Contest; seen: (s: SecretsState) => void }) {
  const [text, setText] = useState('');
  const state = useSecrets(text, c);
  seen(state);
  return <SecretsPanel text={text} onChange={setText} state={state} />;
}

const file = (scope: SecretScope) => JSON.stringify({ format: 'worked-all/secret-bonuses@1', contest: 'secret-test', scopes: [scope] });

describe('the secrets panel', () => {
  it('says ✓ per period for a matching file, and hands its scopes to scoring', async () => {
    let last: SecretsState = { kind: 'none' };
    render(<Harness c={await contest()} seen={(s) => (last = s)} />);
    fireEvent.change(screen.getByLabelText('Secret bonuses file (optional)'), { target: { value: file(SCOPE) } });
    expect(await screen.findByText('✓ January: matches its fingerprint')).toBeTruthy();
    expect(last).toMatchObject({ kind: 'ok', scopes: [SCOPE] });
  });

  it('says ✗ in words for a file that does not match, and for one that is not JSON', async () => {
    let last: SecretsState = { kind: 'none' };
    render(<Harness c={await contest()} seen={(s) => (last = s)} />);
    const box = screen.getByLabelText('Secret bonuses file (optional)');
    fireEvent.change(box, { target: { value: file({ ...SCOPE, rules: [{ ...SCOPE.rules[0]!, times: 3 }] }) } });
    expect(await screen.findByText(/^✗ January: .*don't match the fingerprint/)).toBeTruthy();
    expect(last.kind).toBe('bad');
    fireEvent.change(box, { target: { value: '{' } });
    expect(await screen.findByText('✗ The secrets file is not valid JSON.')).toBeTruthy();
  });
});
