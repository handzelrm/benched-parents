jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import type { RosterMember } from '../domain/types';
import {
  siblingsFor, cleanDraft, familiesByPlayer, linkIsFor, nameKey, parentsLine, profileProblem, kidsLine, suggestPlayers, type FamilyProfile,
} from '../lib/familyProfile';

const fam = (id: string, players: FamilyProfile['players']): FamilyProfile => ({
  id, owner: 'u' + id, name: 'The ' + id, parents: [{ name: 'Pat' }], kids: [], updatedAt: '', players,
});

describe('family profiles', () => {
  it('cleans and checks drafts', () => {
    const d = { name: '  The   Riveras ', parents: [{ name: ' Rob ', role: 'Dad' }, { name: '  ' }], kids: [{ name: 'Jonah', note: ' ' }], note: '' };
    expect(cleanDraft(d)).toEqual({ name: 'The Riveras', parents: [{ name: 'Rob', role: 'Dad' }], kids: [{ name: 'Jonah' }], note: '' });
    expect(profileProblem(d)).toBeUndefined();
    expect(profileProblem({ ...d, name: ' ' })).toMatch(/name/);
    expect(profileProblem({ ...d, parents: [{ name: '' }] })).toMatch(/parent/);
  });

  it('writes lines', () => {
    expect(parentsLine([{ name: 'Rob', role: 'Dad' }, { name: 'Jane' }])).toBe('Rob (Dad), Jane');
    expect(kidsLine([{ name: 'Jonah', note: 'plays 10U' }])).toBe('Jonah (plays 10U)');
  });

  it('finds siblings: the other kids in the family', () => {
    const f = { kids: [{ name: 'Avery' }, { name: 'Jonah', note: '10U' }] };
    expect(siblingsFor(f, 'Avery Rivera').map((k) => k.name)).toEqual(['Jonah']);
    expect(siblingsFor(f, 'Jonah H.').map((k) => k.name)).toEqual(['Avery']);
  });

  it('matches roster players by id or typed name', () => {
    const m = { id: '77', name: 'Avery Rivera' };
    expect(linkIsFor({ teamKey: 't', playerKey: '77', playerName: 'x' }, m)).toBe(true);
    expect(linkIsFor({ teamKey: 't', playerKey: nameKey('avery  rivera'), playerName: 'x' }, m)).toBe(true);
    expect(linkIsFor({ teamKey: 't', playerKey: '78', playerName: 'x' }, m)).toBe(false);
  });

  it('suggests your kids first and groups families by player', () => {
    const r = (id: string, name: string, role: RosterMember['role'] = 'player'): RosterMember => ({ id, name, firstName: name.split(' ')[0], role });
    expect(suggestPlayers([r('1', 'Al B'), r('2', 'Avery H'), r('3', 'Coach C', 'staff')], ['avery']).map((m) => m.id)).toEqual(['2', '1']);
    const rows = familiesByPlayer([
      fam('a', [{ teamKey: 't1', playerKey: '2', playerName: 'Avery H' }, { teamKey: 't2', playerKey: '9', playerName: 'Dex H' }]),
      fam('b', [{ teamKey: 't1', playerKey: '2', playerName: 'Avery H' }]),
      fam('c', [{ teamKey: 't1', playerKey: '1', playerName: 'Al B' }]),
    ], 't1');
    expect(rows.map((x) => [x.link.playerName, x.families.map((f) => f.id)])).toEqual([['Al B', ['c']], ['Avery H', ['a', 'b']]]);
  });
});
