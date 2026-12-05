jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import type { Account, Kid, SportEvent, Team } from '../domain/types';
import { planCalendar, entryFor, NO_KID } from '../lib/calendarPlan';
import { applyShared, eventShareKey, mergeForJoin, readShared, sharedFingerprint, teamShareKey, toShared, type LocalFamily } from '../lib/familyShare';
import { foldSummary } from '../lib/rinkShare';
import { rankRinks, type RinkSummary } from '../lib/rinks';
import { rankWifi, type RinkWifi } from '../lib/rinkWifi';

const acct = (id: string, provider: Account['provider'], config: Record<string, string> = {}): Account =>
  ({ id, provider, label: id, createdAt: '', config });
const team = (accountId: string, remoteId: string, provider: Team['provider'] = 'teamsnap'): Team =>
  ({ id: `${accountId}:${remoteId}`, accountId, provider, remoteId, name: `Team ${remoteId}` });
const kid = (id: string, name: string): Kid => ({ id, name, color: '#123456' });

describe('family sharing', () => {
  // The same TeamSnap team connected on two phones has different local ids.
  const momAccounts = [acct('a1', 'teamsnap'), acct('a2', 'ics', { feedUrl: 'webcal://Example.com/feed.ics' })];
  const dadAccounts = [acct('b1', 'teamsnap')];
  const momTeams = [team('a1', '100'), team('a2', 'team', 'ics')];
  const dadTeams = [team('b1', '100'), team('b1', '200')];

  const momLocal: LocalFamily = {
    kids: [kid('k1', 'Avery'), kid('k2', 'Jonah')],
    teamKids: { 'a1:100': ['k1'], 'a2:team': ['k2'] },
    statsLinks: { 'a1:100': [{ label: 'Stats', url: 'https://x' }] },
    teamStats: {},
    hiddenTeams: ['a2:team'],
  };

  it('keys teams by their source, not the phone', () => {
    expect(teamShareKey(momTeams[0], momAccounts)).toBe('teamsnap:100');
    expect(teamShareKey(dadTeams[0], dadAccounts)).toBe('teamsnap:100');
    expect(teamShareKey(momTeams[1], momAccounts)).toBe('ics:https://example.com/feed.ics');
    expect(teamShareKey(team('d', '1', 'demo'), [])).toBeUndefined();
    expect(eventShareKey({ provider: 'teamsnap', remoteId: '9' } as SportEvent)).toBe('teamsnap:9');
  });

  it('carries one phone\'s settings to the other', () => {
    const doc = toShared(momLocal, momTeams, momAccounts);
    expect(doc.teamKids).toEqual({ 'teamsnap:100': ['k1'], 'ics:https://example.com/feed.ics': ['k2'] });
    expect(doc.hidden).toEqual(['ics:https://example.com/feed.ics']);

    const dad: LocalFamily = { kids: [], teamKids: { 'b1:200': [] }, statsLinks: {}, teamStats: {}, hiddenTeams: [] };
    const applied = applyShared(dad, dadTeams, dadAccounts, doc);
    expect(applied.kids.map((k) => k.name)).toEqual(['Avery', 'Jonah']);
    expect(applied.teamKids['b1:100']).toEqual(['k1']);
    expect(applied.statsLinks['b1:100']).toEqual([{ label: 'Stats', url: 'https://x' }]);
    expect(applied.teamKids['b1:200']).toEqual([]); // a team only Dad has keeps its own setting
  });

  it('keeps teams only the other phone has when uploading', () => {
    const base = toShared(momLocal, momTeams, momAccounts);
    const dad: LocalFamily = { kids: momLocal.kids, teamKids: { 'b1:100': ['k1', 'k2'] }, statsLinks: {}, teamStats: {}, hiddenTeams: [] };
    const doc = toShared(dad, dadTeams, dadAccounts, base);
    expect(doc.teamKids['teamsnap:100']).toEqual(['k1', 'k2']);
    expect(doc.teamKids['ics:https://example.com/feed.ics']).toEqual(['k2']); // Mom's calendar team survives
    expect(doc.hidden).toEqual(['ics:https://example.com/feed.ics']);
  });

  it('matches kids by name when joining', () => {
    const family = toShared(momLocal, momTeams, momAccounts);
    const mine = toShared(
      { kids: [kid('x1', 'avery '), kid('x3', 'Sadie')], teamKids: { 'b1:100': ['x1'], 'b1:200': ['x3', 'x1'] }, statsLinks: {}, teamStats: {}, hiddenTeams: [] },
      dadTeams, dadAccounts,
    );
    const merged = mergeForJoin(family, mine);
    expect(merged.kids.map((k) => k.name)).toEqual(['Avery', 'Jonah', 'Sadie']);
    expect(merged.teamKids['teamsnap:100']).toEqual(['k1']); // the family's choice wins
    expect(merged.teamKids['teamsnap:200']).toEqual(['x3', 'k1']); // new team, Avery mapped to the family's Avery
  });

  it('reads damaged documents safely and fingerprints ignore key order', () => {
    expect(readShared(null).kids).toEqual([]);
    expect(readShared({ kids: [{ nope: 1 }], hidden: [3, 'a'] }).hidden).toEqual(['a']);
    const a = readShared({ teamKids: { x: ['1'], y: ['2'] } });
    const b = readShared({ teamKids: { y: ['2'], x: ['1'] } });
    expect(sharedFingerprint(a)).toBe(sharedFingerprint(b));
  });
});

describe('phone calendar plan', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const ev = (id: string, start: string, extra: Partial<SportEvent> = {}): SportEvent => ({
    id, accountId: 'a', teamId: 't', provider: 'teamsnap', remoteId: id, title: 'Game vs Kings', kind: 'game', start, ...extra,
  });
  const avery = kid('k1', 'Avery');

  it('names events by kid and team and files them in the kid\'s calendar', () => {
    const e = entryFor(ev('1', '2026-12-02T18:00:00Z'), [avery], 'NH10U-2');
    expect(e.title).toBe('Avery: NH10U-2 Game vs Kings');
    expect(e.cal).toBe('k1');
    expect(e.endDate).toBe('2026-12-02T19:00:00.000Z');
    expect(entryFor(ev('1', '2026-12-02T18:00:00Z'), [], undefined).cal).toBe(NO_KID);
  });

  it('adds new events, changes moved ones, removes gone ones', () => {
    const events = [ev('1', '2026-12-02T18:00:00Z'), ev('2', '2026-12-03T18:00:00Z'), ev('old', '2026-11-01T18:00:00Z'), ev('far', '2027-06-01T18:00:00Z')];
    const first = planCalendar(events, () => [avery], () => 'NH10U-2', {}, now);
    expect(first.create.map((c) => c.eventId)).toEqual(['1', '2']);
    const written = Object.fromEntries(first.create.map((c) => [c.eventId, { id: `p${c.eventId}`, fp: c.fp }]));
    written.gone = { id: 'pgone', fp: 'x' };

    const moved = [ev('1', '2026-12-02T19:00:00Z'), ev('2', '2026-12-03T18:00:00Z')];
    const next = planCalendar(moved, () => [avery], () => 'NH10U-2', written, now);
    expect(next.create).toEqual([]);
    expect(next.update.map((u) => [u.eventId, u.phoneId])).toEqual([['1', 'p1']]);
    expect(next.remove).toEqual([{ eventId: 'gone', phoneId: 'pgone' }]);
  });
});

describe('shared rink ratings and Wi-Fi', () => {
  it('folds the server summary into averages', () => {
    const c = foldSummary([
      { rink_key: 'alpha', category: 'coffee', average: '2.50', raters: '2' },
      { rink_key: 'alpha', category: 'warmth', average: 4, raters: 1 },
      { rink_key: 'alpha', category: '_parents', average: null, raters: '3' },
    ]);
    expect(c.alpha).toEqual({ parents: 3, scores: { coffee: 2.5, warmth: 4 }, overall: 3.25 });
  });

  it('ranks by your rating, else other parents\'', () => {
    const r = (key: string, mine?: number): RinkSummary => ({
      key, name: key, visits: 1, overall: mine, rating: mine ? { name: key, scores: { food: mine }, updatedAt: '' } : undefined,
    });
    const ranked = rankRinks([r('a', 2), r('b'), r('c')], 'overall', { b: { parents: 4, overall: 4.5, scores: {} } });
    expect(ranked.map((x) => x.key)).toEqual(['b', 'a', 'c']);
  });

  it('puts recently confirmed Wi-Fi first', () => {
    const w = (id: string, createdAt: string, lastConfirmed?: string): RinkWifi =>
      ({ id, network: id, password: '', postedBy: 'u', createdAt, confirmedBy: lastConfirmed ? ['v'] : [], lastConfirmed });
    const ranked = rankWifi([w('new', '2026-11-20'), w('old', '2026-01-01', '2026-11-29'), w('older', '2025-01-01')]);
    expect(ranked.map((x) => x.id)).toEqual(['old', 'new', 'older']);
  });
});
