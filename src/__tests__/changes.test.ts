import { describeChange, diffSchedule, snapshotOf } from '../lib/changes';
import { event } from './fixtures';

const now = new Date('2026-12-01T12:00:00Z');
const base = [
  event('e1', 't1', '2026-12-05T15:00:00Z', { title: 'Game vs Tigers', location: 'Rink 1' }),
  event('e2', 't1', '2026-12-06T15:00:00Z', { title: 'Practice' }),
  event('old', 't1', '2026-11-20T15:00:00Z'),
  event('far', 't1', '2027-02-01T15:00:00Z'),
];

describe('snapshotOf', () => {
  it('keeps only upcoming events', () => {
    expect(Object.keys(snapshotOf(base, now)).sort()).toEqual(['e1', 'e2', 'far']);
  });
});

describe('diffSchedule', () => {
  const prev = snapshotOf(base, now);
  const kinds = (next: typeof base) => diffSchedule(prev, snapshotOf(next, now), now).map((c) => `${c.kind}:${c.eventId}`);

  it('reports nothing when nothing changed, even if time formats differ', () => {
    expect(kinds(base.map((e) => (e.id === 'e1' ? { ...e, start: '2026-12-05T15:00:00.000+00:00' } : e)))).toEqual([]);
  });
  it('reports a moved event', () => {
    const next = base.map((e) => (e.id === 'e1' ? { ...e, start: '2026-12-05T16:00:00Z' } : e));
    const [c] = diffSchedule(prev, snapshotOf(next, now), now);
    expect(c).toMatchObject({ kind: 'moved', eventId: 'e1', before: { start: '2026-12-05T15:00:00Z' } });
  });
  it('reports a new location but not a removed one', () => {
    expect(kinds(base.map((e) => (e.id === 'e1' ? { ...e, location: 'Rink 2' } : e)))).toEqual(['location:e1']);
    expect(kinds(base.map((e) => (e.id === 'e1' ? { ...e, location: undefined } : e)))).toEqual([]);
  });
  it('reports new and cancelled events inside the window only', () => {
    const next = [...base.filter((e) => e.id !== 'e2' && e.id !== 'far'), event('e3', 't2', '2026-12-10T15:00:00Z'), event('far2', 't2', '2027-03-01T15:00:00Z')];
    expect(kinds(next)).toEqual(['cancelled:e2', 'new:e3']);
  });
  it('reports an event moved into the window', () => {
    expect(kinds(base.map((e) => (e.id === 'far' ? { ...e, start: '2026-12-08T15:00:00Z' } : e)))).toEqual(['moved:far']);
  });
});

describe('describeChange', () => {
  it('words a time change on the same day', () => {
    const [c] = diffSchedule(snapshotOf(base, now), snapshotOf(base.map((e) => (e.id === 'e1' ? { ...e, start: '2026-12-05T16:00:00Z' } : e)), now), now);
    const d = describeChange(c, 'Jonah · 8U BLUE SMITH');
    expect(d.title).toBe('Jonah · 8U BLUE SMITH: time changed');
    expect(d.body).toMatch(/^Game vs Tigers is now .+ \(was .+\)$/);
  });
  it('words a cancellation', () => {
    const d = describeChange({ kind: 'cancelled', eventId: 'x', teamId: 't', title: 'Practice', start: '2026-12-06T15:00:00Z' }, 'Avery · NH10U-2');
    expect(d.title).toBe('Avery · NH10U-2: cancelled');
  });
});
