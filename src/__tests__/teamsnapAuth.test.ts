jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { expiresSoon, refreshSecrets, secretsFrom } from '../lib/teamsnapAuth';
import { checkResult, claimToken, expectState, isRepeat, parseOAuthUrl } from '../lib/oauthReturn';

describe('TeamSnap sign-in', () => {
  it('reads tokens and expiry from a token response', () => {
    expect(secretsFrom({ access_token: 'a', refresh_token: 'r', expires_in: 7200 }, 1000))
      .toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: String(1000 + 7_200_000) });
    expect(secretsFrom({ access_token: 'a' })).toEqual({ accessToken: 'a' });
    expect(() => secretsFrom({})).toThrow();
  });

  it('knows when a token is about to expire', () => {
    expect(expiresSoon({ expiresAt: '100000' }, 50_000)).toBe(true);
    expect(expiresSoon({ expiresAt: '1000000' }, 50_000)).toBe(false);
    expect(expiresSoon({}, 50_000)).toBe(false);
  });

  it('keeps the old refresh token when the server does not rotate it', async () => {
    const f = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ access_token: 'new', expires_in: 60 }) });
    (globalThis as any).fetch = f;
    const out = await refreshSecrets({ accessToken: 'old', refreshToken: 'r1' }, 'cid');
    expect(out.accessToken).toBe('new');
    expect(out.refreshToken).toBe('r1');
    expect(String(f.mock.calls[0][1].body)).toContain('grant_type=refresh_token');
  });

  it('reports a failed renewal', async () => {
    (globalThis as any).fetch = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) });
    await expect(refreshSecrets({ accessToken: 'x', refreshToken: 'r' }, 'cid')).rejects.toThrow('invalid_grant');
  });

  it('parses code and implicit sign-in returns', () => {
    expect(parseOAuthUrl('sideline://oauth?code=abc&state=s')).toMatchObject({ code: 'abc', state: 's' });
    expect(parseOAuthUrl('sideline://oauth#access_token=t&expires_in=7200&state=s'))
      .toMatchObject({ accessToken: 't', expiresIn: '7200', state: 's' });
  });

  it('ignores the same sign-in return arriving a second time', () => {
    expectState('s1');
    const r = parseOAuthUrl('sideline://oauth?code=c1&state=s1');
    expect(isRepeat(r)).toBe(false);
    expect(checkResult(r).error).toBeUndefined();
    expect(claimToken('c1')).toBe(true);
    expect(isRepeat(r)).toBe(true);
  });
});
