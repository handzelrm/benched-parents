jest.mock('expo-secure-store', () => ({}), { virtual: true });
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { byRoster, toRosterMember } from '../providers/teamsnap';
import { labelFor, normalizeUrl } from '../lib/statsLinks';

describe('TeamSnap roster', () => {
  it('maps members to players and staff, without contact details', () => {
    const p = toRosterMember({ id: 5, first_name: 'Avery', last_name: 'H', jersey_number: 12, position: 'F', email_addresses: ['x@y.z'] });
    expect(p).toEqual({ id: '5', name: 'Avery H', firstName: 'Avery', jersey: '12', position: 'F', role: 'player', title: undefined });
    const c = toRosterMember({ id: 6, first_name: 'Jack', last_name: 'Webb', is_non_player: true, is_manager: true });
    expect(c).toMatchObject({ role: 'staff', title: 'Manager' });
    expect(JSON.stringify(p)).not.toContain('@');
  });

  it('orders players by number, unnumbered next, then staff', () => {
    const list = [
      toRosterMember({ id: 1, first_name: 'Coach', is_non_player: true }),
      toRosterMember({ id: 2, first_name: 'Zed' }),
      toRosterMember({ id: 3, first_name: 'Amy', jersey_number: '22' }),
      toRosterMember({ id: 4, first_name: 'Bo', jersey_number: 3 }),
    ].sort(byRoster);
    expect(list.map((m) => m.firstName)).toEqual(['Bo', 'Amy', 'Zed', 'Coach']);
  });
});

describe('stats links', () => {
  it('accepts pasted links with or without https', () => {
    expect(normalizeUrl('gamesheetstats.com/seasons/123')).toBe('https://gamesheetstats.com/seasons/123');
    expect(normalizeUrl(' https://www.myhockeyrankings.com/team-info/1 ')).toBe('https://www.myhockeyrankings.com/team-info/1');
    expect(normalizeUrl('not a link')).toBeUndefined();
    expect(normalizeUrl('javascript:alert(1)')).toBeUndefined();
    expect(normalizeUrl('hello')).toBeUndefined();
  });

  it('names known hockey stats sites', () => {
    expect(labelFor('https://gamesheetstats.com/x')).toBe('GameSheet');
    expect(labelFor('https://www.myhockeyrankings.com/x')).toBe('MyHockey Rankings');
    expect(labelFor('https://www.pahl.org/stats')).toBe('pahl.org');
  });
});
