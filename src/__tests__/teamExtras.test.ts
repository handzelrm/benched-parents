jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { cleanUrl, fromTeamApp, mergeDetails, signupSummary, signupView, siteName, SUGGESTED, type SignupItem } from '../lib/teamExtras';

describe('game details', () => {
  it('reads what TeamSnap gives', () => {
    expect(fromTeamApp({ uniform: 'Dark', locationDetails: 'Locker Room 4, Rink #2' })).toEqual({ jersey: 'Dark', lockerRoom: 'Locker room 4', rink: 'Rink 2' });
    expect(fromTeamApp({ locationDetails: 'sheet B' }).rink).toBe('Sheet B');
    expect(fromTeamApp({})).toEqual({ jersey: undefined, lockerRoom: undefined, rink: undefined });
  });
  it('prefers what a parent set, and says where each value came from', () => {
    const m = mergeDetails({ jersey: 'Dark', rink: 'Rink 2' }, { jersey: 'White', lockerRoom: '5' });
    expect(m.value).toEqual({ jersey: 'White', lockerRoom: '5', rink: 'Rink 2' });
    expect(m.source).toEqual({ jersey: 'parent', lockerRoom: 'parent', rink: 'app' });
  });
});

describe('sign-ups', () => {
  const rows: SignupItem[] = [
    { id: '1', list: 'tailgate', item: 'plates', claimedBy: 'u1', claimer: 'jane', addedBy: 'u1' },
    { id: '2', list: 'tailgate', item: 'Ice', addedBy: 'u2' },
    { id: '3', list: 'snack', item: 'Team snack', claimedBy: 'u3', claimer: 'rob', addedBy: 'u3' },
  ];
  it('lists needed items, then claimed, then suggestions not already there', () => {
    const v = signupView(rows, 'tailgate');
    expect(v[0].item).toBe('Ice');
    expect(v[1].item).toBe('plates');
    expect(v.filter((x) => x.item.toLowerCase() === 'plates')).toHaveLength(1);
    expect(v).toHaveLength(SUGGESTED.tailgate.length + 1);
  });
  it('summarizes', () => {
    expect(signupSummary(rows, 'snack')).toBe('rob: Team snack');
    expect(signupSummary(rows, 'tailgate')).toBe('1 item claimed · 1 still needed');
    expect(signupSummary([], 'snack')).toBe('Nobody signed up yet');
  });
});

describe('media links', () => {
  it('cleans links and names sites', () => {
    expect(cleanUrl('photos.app.goo.gl/abc')).toBe('https://photos.app.goo.gl/abc');
    expect(cleanUrl('http://youtube.com/x')).toBe('https://youtube.com/x');
    expect(cleanUrl('javascript:alert(1)')).toBeUndefined();
    expect(cleanUrl('not a link')).toBeUndefined();
    expect(siteName('https://www.youtube.com/watch?v=1')).toBe('YouTube');
    expect(siteName('https://photos.app.goo.gl/abc')).toBe('Google Photos');
    expect(siteName('https://example.org/a')).toBe('example.org');
  });
});
