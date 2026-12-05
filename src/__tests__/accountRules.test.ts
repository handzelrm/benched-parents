jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { friendlyAuthError, isGeneratedUsername, lockAfterMs, parseAuthLink, passwordProblem, shouldRelock, usernameProblem, validEmail } from '../lib/accountRules';

describe('account rules', () => {
  it('checks usernames like the database does', () => {
    expect(usernameProblem('averys_dad')).toBeUndefined();
    expect(usernameProblem('ab')).toMatch(/3/);
    expect(usernameProblem('has space')).toMatch(/Letters/);
    expect(usernameProblem('x'.repeat(25))).toMatch(/24/);
  });
  it('checks emails', () => {
    expect(validEmail('parent@example.com')).toBe(true);
    expect(validEmail('parent@example')).toBe(false);
  });
  it('refuses weak passwords', () => {
    expect(passwordProblem('short')).toMatch(/10/);
    expect(passwordProblem('aaaaaaaaaaaa')).toMatch(/repeat/);
    expect(passwordProblem('mypassword99')).toMatch(/guess/);
    expect(passwordProblem('averysdad-rink-2026', ['averysdad'])).toMatch(/username/);
    expect(passwordProblem('cold-stands-hot-cocoa')).toBeUndefined();
  });
  it('explains Supabase errors', () => {
    expect(friendlyAuthError(new Error('Invalid login credentials'))).toMatch(/don't match/);
    expect(friendlyAuthError({ message: 'Database error saving new user' })).toMatch(/username/);
  });
  it('reads email links back into the app', () => {
    expect(parseAuthLink('sideline://auth-callback?next=reset&code=abc')).toEqual({ code: 'abc', reset: true, google: false, error: undefined });
    expect(parseAuthLink('sideline://auth-callback?code=xyz')).toMatchObject({ code: 'xyz', reset: false });
    expect(parseAuthLink('sideline://auth-callback#error=access_denied&error_description=Email+link+is+invalid+or+has+expired').error)
      .toBe('Email link is invalid or has expired');
  });
  it('relocks after the chosen time away', () => {
    expect(shouldRelock(undefined, 10)).toBe(false);
    expect(shouldRelock(0, 5 * 60_000, lockAfterMs('5m'))).toBe(true);
    expect(shouldRelock(0, 5 * 60_000)).toBe(false); // default is an hour
    expect(shouldRelock(0, 60 * 60_000)).toBe(true);
    expect(shouldRelock(0, 30 * 24 * 60 * 60_000, lockAfterMs('restart'))).toBe(false);
    expect(lockAfterMs('nonsense')).toBe(lockAfterMs('1h'));
  });
});

describe('rink wifi posts', () => {
  it('needs a network name and keeps posts short', () => {
     
    const { wifiProblem } = require('../lib/rinkWifi');
    expect(wifiProblem({ network: 'RinkGuest', password: 'skate2026', note: '' })).toBeUndefined();
    expect(wifiProblem({ network: 'Open Rink', password: '', note: '' })).toBeUndefined();
    expect(wifiProblem({ network: '  ', password: 'x', note: '' })).toMatch(/network name/);
    expect(wifiProblem({ network: 'a'.repeat(65), password: '', note: '' })).toMatch(/64/);
    expect(wifiProblem({ network: 'Rink', password: '', note: 'n'.repeat(201) })).toMatch(/200/);
  });
});

describe('Google sign-in', () => {
  it('spots the placeholder username a Google sign-up gets (migration 0009)', () => {
    expect(isGeneratedUsername('user_3f9a1c2b7d')).toBe(true);
    expect(isGeneratedUsername('user_3f9a1c2b')).toBe(true);
    expect(isGeneratedUsername('user_rinkside')).toBe(false);
    expect(isGeneratedUsername('rinkside_mom')).toBe(false);
    expect(isGeneratedUsername(undefined)).toBe(false);
  });

  it('reads the code from the Google return link', () => {
    expect(parseAuthLink('sideline://auth-callback?next=google&code=abc123')).toEqual({ code: 'abc123', reset: false, google: true, error: undefined });
    expect(parseAuthLink('sideline://auth-callback?next=google#error=server_error&error_description=Database+error+saving+new+user').error).toBe('Database error saving new user');
    expect(parseAuthLink('sideline://auth-callback?next=google&error=access_denied&error_description=Access+denied').error).toBe('Access denied');
  });

  it('explains Google errors in plain words', () => {
    expect(friendlyAuthError(new Error('Unsupported provider: provider is not enabled'))).toMatch(/isn't turned on/);
    expect(friendlyAuthError(new Error('Access denied'))).toMatch(/cancelled/);
  });
});
