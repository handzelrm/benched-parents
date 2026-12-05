import type { SportEvent } from '../domain/types';
import { nextWeekStart, rsvpDue, summaryDue, weekKey, weekSummary } from '../lib/digest';

const ev = (id: string, start: Date, patch: Partial<SportEvent> = {}): SportEvent => ({
  id, accountId: 'a', teamId: 't1', provider: 'teamsnap', remoteId: id, title: id, kind: 'practice',
  start: start.toISOString(), canRsvp: true, rsvp: 'none', ...patch,
});
// Sunday 29 Nov 2026, 6pm local
const sunday = new Date(2026, 10, 29, 18, 0);
const at = (days: number, hour = 17) => new Date(2026, 10, 29 + days, hour, 0);

describe('RSVP reminders', () => {
  it('picks unanswered RSVP-able events in the next 5 days, once', () => {
    const events = [
      ev('soon', at(2)),
      ev('answered', at(2), { rsvp: 'yes' }),
      ev('feed', at(2), { canRsvp: false }),
      ev('far', at(9)),
      ev('past', at(-1)),
      ev('done', at(3)),
    ];
    expect(rsvpDue(events, new Set(['done']), sunday).map((e) => e.id)).toEqual(['soon']);
  });
});

describe('weekly summary', () => {
  it('is due on Sunday evening, once per week', () => {
    expect(summaryDue(sunday, undefined)).toBe(true);
    expect(summaryDue(new Date(2026, 10, 29, 9), undefined)).toBe(false); // Sunday morning
    expect(summaryDue(new Date(2026, 10, 28, 19), undefined)).toBe(false); // Saturday
    expect(summaryDue(sunday, weekKey(nextWeekStart(sunday)))).toBe(false);
  });

  it('covers next Monday to Sunday', () => {
    const monday = nextWeekStart(sunday);
    expect([monday.getDay(), monday.getDate(), monday.getHours()]).toEqual([1, 30, 0]);
    expect(nextWeekStart(new Date(2026, 10, 30, 10)).getDate()).toBe(7); // from a Monday: the following one
  });

  it('groups the week by kid with games, practices, overlaps and open RSVPs', () => {
    const events = [
      ev('g1', at(1), { kind: 'game', teamId: 'avery', rsvp: 'yes' }),
      ev('p1', at(2), { teamId: 'avery', rsvp: 'yes' }),
      ev('p2', at(2), { teamId: 'jonah' }), // same time as p1 → overlap
      ev('nextweek', at(9), { teamId: 'jonah' }),
      ev('today', at(0, 19), { teamId: 'jonah' }),
    ];
    const who = (e: SportEvent) => (e.teamId === 'avery' ? 'Avery' : 'Jonah');
    const r = weekSummary(events, who, nextWeekStart(sunday));
    expect(r.count).toBe(3);
    expect(r.body).toContain('Avery: 1 game, 1 practice');
    expect(r.body).toContain('Jonah: 1 practice');
    expect(r.body).toContain('1 overlap to sort out');
    expect(r.body).toContain('1 RSVP still open');
  });

  it('says so when the week is empty', () => {
    expect(weekSummary([], () => 'x', nextWeekStart(sunday)).body).toMatch(/No games/);
  });
});
