import type { SportEvent } from '../domain/types';
import { arriveEarly, DEFAULT_LEAVE, distanceKm, driveFor, estimateDrive, leavePlan, readLeavePrefs, remindable } from '../lib/leaveBy';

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
    expect(estimateDrive(20)).toBe(40);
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
