import { findConflicts } from '../lib/conflicts';
import { event } from './fixtures';

describe('findConflicts', () => {
  it('flags overlapping events on different teams', () => {
    const a = event('a', 't1', '2026-12-05T15:00:00Z', { end: '2026-12-05T16:00:00Z' });
    const b = event('b', 't2', '2026-12-05T15:30:00Z');
    const c = event('c', 't2', '2026-12-05T16:00:00Z');
    const { pairs, ids } = findConflicts([c, b, a]);
    expect(pairs.map(([x, y]) => [x.id, y.id])).toEqual([['a', 'b']]);
    expect([...ids].sort()).toEqual(['a', 'b']);
  });
  it('ignores overlaps on the same team and all-day events', () => {
    const a = event('a', 't1', '2026-12-05T15:00:00Z');
    const b = event('b', 't1', '2026-12-05T15:30:00Z');
    const c = event('c', 't2', '2026-12-05T00:00:00Z', { allDay: true });
    expect(findConflicts([a, b, c]).pairs).toEqual([]);
  });
  it('treats a missing end as one hour', () => {
    const a = event('a', 't1', '2026-12-05T15:00:00Z');
    const b = event('b', 't2', '2026-12-05T15:59:00Z');
    expect(findConflicts([a, b]).pairs).toHaveLength(1);
  });
});
