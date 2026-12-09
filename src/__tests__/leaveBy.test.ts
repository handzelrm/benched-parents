import type { SportEvent } from '../domain/types';
import { arriveEarly, DEFAULT_LEAVE, distanceKm, driveFor, estimateDrive, geocodeQuery, hasAddress, leavePlan, roadDriveMinutes, namesRink, pickRinkMatch, placeLine, readLeavePrefs, remindable } from '../lib/leaveBy';

const ev = (p: Partial<SportEvent>): SportEvent => ({
  id: 'e', accountId: 'a', teamId: 't', provider: 'teamsnap', remoteId: 'r', title: 'Game', kind: 'game', start: '2026-12-01T23:10:00Z', ...p,
});

describe('leave by', () => {
  it('uses per-kind arrive-early, or the team time when allowed', () => {
    const p = { ...DEFAULT_LEAVE, early: { game: 60, practice: 30, event: 15 } };
    expect(arriveEarly(ev({ kind: 'practice' }), p)).toEqual({ minutes: 30, fromTeam: false });
    expect(arriveEarly(ev({ kind: 'game' }), p)).toEqual({ minutes: 60, fromTeam: false });
    expect(arriveEarly(ev({ kind: 'game', arriveMinutesEarly: 45 }), p)).toEqual({ minutes: 45, fromTeam: true });
    expect(arriveEarly(ev({ kind: 'game', arriveMinutesEarly: 45 }), { ...p, useTeamTime: false }).minutes).toBe(60);
    expect(arriveEarly(ev({ kind: 'practice', arriveMinutesEarly: 0 }), p)).toEqual({ minutes: 30, fromTeam: false });
  });

  it('picks drive time: set, then estimate from home, then default', () => {
    const home = { lat: 40.38, lng: -80.05 };
    const p = { ...DEFAULT_LEAVE, home };
    expect(driveFor('alpha', p, { alpha: 25 }, {})).toEqual({ minutes: 25, source: 'set' });
    const est = driveFor('alpha', p, {}, { alpha: { lat: 40.55, lng: -79.95 } });
    expect(est.source).toBe('estimate');
    expect(est.minutes % 5).toBe(0);
    expect(driveFor('alpha', DEFAULT_LEAVE, {}, { alpha: { lat: 40.55, lng: -79.95 } })).toEqual({ minutes: 20, source: 'default' });
    expect(Math.round(distanceKm(home, { lat: 40.55, lng: -79.95 }))).toBe(21);
    expect(estimateDrive(0)).toBe(5);
    expect(estimateDrive(5)).toBe(15);
    expect(estimateDrive(20)).toBe(35);
    expect(estimateDrive(60)).toBe(70);
    // A rink "found" across the country is a bad address match: use the default instead.
    expect(driveFor('alpha', p, {}, { alpha: { lat: 34.05, lng: -118.24 } })).toEqual({ minutes: 20, source: 'default' });
  });

  it('prefers Google road time over the straight-line estimate', () => {
    const p = { ...DEFAULT_LEAVE, home: { lat: 40.38, lng: -80.05 } };
    const spot = { lat: 41.5, lng: -81.69, place: 'Cleveland, OH', road: { minutes: 128, km: 215 } };
    expect(driveFor('barons', p, {}, { barons: spot })).toEqual({ minutes: 135, source: 'road', km: 215, place: 'Cleveland, OH' });
    expect(driveFor('barons', p, { barons: 120 }, { barons: spot }).source).toBe('set');
    expect(roadDriveMinutes(0)).toBe(5);
    expect(roadDriveMinutes(12.2)).toBe(20);
  });

  it('trusts a near-home match only when it is named after the rink', () => {
    expect(hasAddress('Barons Bus Arena')).toBe(false);
    expect(hasAddress('Alpha Ice Complex, 6 Alpha Dr, Pittsburgh, PA')).toBe(true);
    type M = { name?: string; street?: string | null; at: string };
    const cleveland: M = { name: 'Barons Bus Arena', street: null, at: 'cleveland' };
    // The geocoder's near-home guess: a street or the town, not the arena.
    expect(pickRinkMatch<M>('Barons Bus Arena', { name: '412', street: '412 Main St', at: 'home' }, cleveland)?.at).toBe('cleveland');
    expect(pickRinkMatch<M>('Barons Bus Arena', { name: 'Bethel Park', at: 'home' }, cleveland)?.at).toBe('cleveland');
    // A real nearby rink of that name wins over one elsewhere.
    expect(pickRinkMatch('Ice Line - Rink 2', { name: 'Ice Line Quad Rinks', at: 'near' }, { name: 'Ice Line', at: 'far' })?.at).toBe('near');
    expect(pickRinkMatch('Ice Line', undefined, undefined)).toBeUndefined();
    expect(namesRink('Rostraver Ice Garden', { name: 'Ice Arena' })).toBe(false);
  });

  it('formats the matched town, state and ZIP', () => {
    expect(placeLine({ city: 'Bethel Park', state: 'Pennsylvania', zip: '15102' })).toBe('Bethel Park, PA 15102');
    expect(placeLine({ city: 'Toronto', state: 'Ontario', zip: 'M5V 2T6' })).toBe('Toronto, Ontario M5V 2T6');
    expect(placeLine({ state: 'Ohio' })).toBe('OH');
    expect(placeLine({})).toBe('');
  });

  it('looks rinks up without the sheet number, near home when there is no address', () => {
    expect(geocodeQuery('Alpha Ice Complex - Rink 2, 6 Alpha Dr, Pittsburgh, PA', 'Bethel Park, PA')).toBe('Alpha Ice Complex, 6 Alpha Dr, Pittsburgh, PA');
    expect(geocodeQuery('Ice Line (Sheet B)', 'West Chester, PA')).toBe('Ice Line, West Chester, PA');
    expect(geocodeQuery('Rostraver Ice Garden', undefined)).toBe('Rostraver Ice Garden');
    expect(geocodeQuery('300 Arena Dr', 'Erie, PA')).toBe('300 Arena Dr');
  });

  it('works out leave and arrive times', () => {
    const plan = leavePlan(ev({ kind: 'practice', start: '2026-12-01T23:10:00Z' }), DEFAULT_LEAVE, { minutes: 20, source: 'default' });
    expect(plan.arriveAt.toISOString()).toBe('2026-12-01T22:40:00.000Z');
    expect(plan.leaveAt.toISOString()).toBe('2026-12-01T22:20:00.000Z');
  });

  it('reads saved prefs and picks remindable events', () => {
    expect(readLeavePrefs('{"on":true,"early":{"game":45}}').early).toEqual({ game: 45, practice: 30, event: 15 });
    expect(readLeavePrefs('nope')).toEqual(DEFAULT_LEAVE);
    const now = new Date('2026-12-01T12:00:00Z');
    const list = remindable([
      ev({ id: 'a' }), ev({ id: 'past', start: '2026-11-30T12:00:00Z' }), ev({ id: 'no', rsvp: 'no' }),
      ev({ id: 'allday', allDay: true }), ev({ id: 'far', start: '2026-12-20T12:00:00Z' }),
    ], now);
    expect(list.map((e) => e.id)).toEqual(['a']);
  });
});
