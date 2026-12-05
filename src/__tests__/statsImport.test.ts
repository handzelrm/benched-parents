jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import type { RosterMember } from '../domain/types';
import { importStats, normName, parseCsv, statLine } from '../lib/statsImport';

const roster: RosterMember[] = [
  { id: 'm1', name: 'Avery Rivera', firstName: 'Avery', jersey: '21', role: 'player' },
  { id: 'm2', name: 'Ben Ross', jersey: '25', role: 'player' },
  { id: 'm3', name: 'Oliver Chen', jersey: '55', role: 'player' },
  { id: 'm4', name: 'Charlie Park', jersey: '57', role: 'player' },
  { id: 'c1', name: 'Coach Smith', role: 'staff' },
];

const DIVISION = `﻿RK,Player,#,Team,GP,G,A,PTS,PIM
1,"Rivera, Avery",21,Northtown Hawks,6,4,3,7,2
2,Somebody Else,21,Erie Junior Otters,4,5,1,6,0
3,Ben Ross,25,Northtown Hawks,6,2,2,4,0
4,Oli Chen,55,Northtown Hawks,5,1,1,2,4
5,Zed Other,99,Northtown Yetis,2,0,1,1,0
`;

describe('stats import', () => {
  it('parses quoted CSV and other separators', () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
    expect(parseCsv('Name;GP\r\nX;3\r\n')).toEqual([['Name', 'GP'], ['X', '3']]);
  });

  it('normalizes names', () => {
    expect(normName('Rivera, Avery')).toBe('avery rivera');
    expect(normName('José Núñez (C)')).toBe('jose nunez');
  });

  it('matches a division-wide export to this team only', () => {
    const r = importStats(DIVISION, roster, undefined, new Date('2026-11-28T12:00:00Z'));
    expect(r.kind).toBe('skater');
    expect(r.fileTeam).toBe('Northtown Hawks');
    expect(r.matched).toBe(3); // Avery by name, Ben by name, Oliver by last name + jersey
    expect(r.missing).toEqual(['Charlie Park']);
    expect(r.stats.members.m1.skater).toEqual({ gp: 6, g: 4, a: 3, pts: 7, pim: 2 });
    expect(r.stats.members.m3.skater?.pts).toBe(2);
    expect(statLine(r.stats.members.m1)).toBe('6 GP · 4 G · 3 A · 7 PTS · 2 PIM');
  });

  it('adds goalie stats next to skater stats', () => {
    const first = importStats(DIVISION, roster);
    const goalies = 'Name,No.,Team,GP,W,L,GA,SV%,GAA,SO\nCharlie Park,57,Northtown Hawks,3,2,1,6,91.2,2.00,1\n';
    const r = importStats(goalies, roster, first.stats);
    expect(r.kind).toBe('goalie');
    expect(r.stats.members.m4.goalie).toMatchObject({ gp: 3, w: 2, l: 1, svPct: 0.912, gaa: 2, so: 1 });
    expect(r.stats.members.m1.skater?.pts).toBe(7); // kept from the player import
    expect(statLine(r.stats.members.m4)).toBe('3 GP · 2-1 · .912 SV% · 2.00 GAA · 1 SO');
  });

  it('works with separate first and last name columns and no team column', () => {
    const r = importStats('First Name,Last Name,Jersey,Games Played,Goals,Assists,Points\nBen,Ross,25,6,2,2,4\n', roster);
    expect(r.stats.members.m2.skater?.gp).toBe(6);
  });

  it('explains files it cannot use', () => {
    expect(() => importStats('hello,world\n1,2', roster)).toThrow(/doesn't look like a stats export/);
    expect(() => importStats('Player,GP,PTS\nNobody Here,1,1\n', roster)).toThrow(/None of this roster/);
  });
});

describe('stats inbox', () => {
   
  const inbox = require('../lib/statsInbox') as typeof import('../lib/statsInbox');
  it('recognizes files handed to the app', () => {
    expect(inbox.isIncomingFile('content://com.android.providers.downloads.documents/document/42')).toBe(true);
    expect(inbox.isIncomingFile('sideline://oauth?code=x')).toBe(false);
    expect(inbox.isIncomingFile('/team/abc')).toBe(false);
  });
  it('finds the GameSheet export pages among a team\'s links', () => {
    const links = [
      { label: 'Standings', url: 'https://gamesheetstats.com/seasons/15887/standings?filter%5Bdivision%5D=86182' },
      { label: 'Players', url: 'https://gamesheetstats.com/seasons/15887/players?filter%5Bdivision%5D=86182' },
      { label: 'Goalies', url: 'https://gamesheetstats.com/seasons/15887/goalies' },
    ];
    expect(inbox.exportPage(links, 'players')).toContain('/players?');
    expect(inbox.exportPage(links, 'goalies')).toContain('/goalies');
    expect(inbox.exportPage(links.slice(0, 1), 'players')).toBeUndefined();
  });
  it('remembers the team that asked, for a while', async () => {
    await inbox.setImportTarget('team-1', 1000);
    expect(await inbox.getImportTarget(1000 + 60_000)).toBe('team-1');
    expect(await inbox.getImportTarget(1000 + inbox.TARGET_TTL_MS + 1)).toBeUndefined();
  });
});

describe('team page', () => {
   
  const inbox = require('../lib/statsInbox') as typeof import('../lib/statsInbox');
  const division = [
    { label: 'PA Hockey 10U A3 · Standings', url: 'https://gamesheetstats.com/seasons/15887/standings?filter%5Bdivision%5D=86182' },
  ];
  it('recognizes a team page and saves it first', () => {
    const url = 'https://gamesheetstats.com/seasons/15887/teams/412345';
    expect(inbox.isGameSheetTeamPage(url)).toBe(true);
    expect(inbox.isGameSheetTeamPage(division[0].url)).toBe(false);
    const links = inbox.withTeamPage(division, url, 'Northtown Hawks');
    expect(links[0]).toEqual({ label: 'Northtown Hawks · Team stats (PA Hockey 10U A3)', url });
    expect(inbox.standingsPage(links)).toBe(division[0].url);
    const replaced = inbox.withTeamPage(links, 'https://gamesheetstats.com/seasons/15887/teams/9', 'PV');
    expect(replaced.filter((l) => inbox.isGameSheetTeamPage(l.url))).toHaveLength(1);
  });
});

describe('GameSheet exports (real headers, made-up players)', () => {
   
  const { missingNote } = require('../lib/statsImport') as typeof import('../lib/statsImport');
  const team: RosterMember[] = [
    { id: 'a', name: 'Alex Able', jersey: '9', role: 'player' },
    { id: 'b', name: 'Charles Webb', jersey: '65', role: 'player' },
    { id: 'c', name: 'Gary Goalie', jersey: '41', role: 'player' },
    { id: 'd', name: 'Dana Didnt', jersey: '3', role: 'player' },
  ];
  const players = `RK,Player,#,POS.,GP,G,A,PTS,'+/-,PPG,PPA,SHG,SHA,PIM,HT,Pt/G,GWG,FG,OTG,UA,EN,SOG,SOSH,SOWG,SO%,PIMPG,SHOTS
1,ALEX ABLE,9,F,1,1,1,2,0,0,1,0,0,2,0,2,0,0,0,0,0,0,0,0,0,2,0
2,CHARLIE WEBB,65,F,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
`;
  const goalies = `RK,Goalie,#,GP,GS,SA,GA,GAA,SV,SV%,W,L,T,SOL,OTL,PPGA,SHGA,SO,MIN,G,A,PTS,SH
1,GARY GOALIE,41,1,1,21,2,2.50,19,.905,1,0,0,0,0,0,0,0,36,0,0,0,0
`;
  it('imports a team player export, including players without points', () => {
    const r = importStats(players, team);
    expect(r.leagueFile).toBe(false);
    expect(r.stats.members.a.skater).toEqual({ gp: 1, g: 1, a: 1, pts: 2, pim: 2 });
    expect(r.stats.members.b.skater?.pts).toBe(0); // "Charlie" on GameSheet, "Charles" on TeamSnap: jersey + last name
    expect(r.missing).toEqual(['Gary Goalie', 'Dana Didnt']);
    expect(missingNote(r)).toMatch(/not in a GameSheet game/);
  });
  it('imports the team goalie export, then leaves goalies out of later skater gaps', () => {
    const g = importStats(goalies, team, importStats(players, team).stats);
    expect(g.kind).toBe('goalie');
    expect(statLine(g.stats.members.c)).toBe('1 GP · 1-0 · .905 SV% · 2.50 GAA');
    expect(importStats(players, team, g.stats).missing).toEqual(['Dana Didnt']);
  });
});
