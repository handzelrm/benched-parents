import { event } from './fixtures';
import { rankRinks, rinkKey, rinkResolver, rinkTip, summarizeRinks, type RinkRating } from '../lib/rinks';

const rating = (name: string, scores: RinkRating['scores']): RinkRating => ({ name, scores, updatedAt: '' });

describe('rinks', () => {
  it('treats sheets and addresses of one rink as the same rink', () => {
    const k = rinkKey('Alpha Ice Complex');
    expect(rinkKey('Alpha Ice Complex - Rink 2')).toBe(k);
    expect(rinkKey('alpha ice complex (Sheet B)')).toBe(k);
    expect(rinkKey('Alpha Ice Complex, 123 Main St, Pittsburgh PA')).toBe(k);
    expect(rinkKey('Robert Morris - Ice Arena')).toBe('robert morris ice arena');
    expect(rinkKey('')).toBeUndefined();
  });

  it('lists every rink on the schedule with visits and the next visit', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    const events = [
      event('a', 't1', '2026-11-20T15:00:00Z', { location: 'Alpha Ice Complex' }),
      event('b', 't1', '2026-11-30T22:00:00Z', { location: 'Alpha Ice Complex - Rink 2' }),
      event('c', 't2', '2026-11-29T15:00:00Z', { location: 'Palmer Imaging Arena' }),
      event('d', 't2', '2026-11-29T18:00:00Z'), // no location
    ];
    const rinks = summarizeRinks(events, { 'old rink': rating('Old Rink', { coffee: 5 }) }, now);
    expect(rinks.map((r) => r.name).sort()).toEqual(['Alpha Ice Complex', 'Old Rink', 'Palmer Imaging Arena']);
    const alpha = rinks.find((r) => r.name === 'Alpha Ice Complex')!;
    expect(alpha.visits).toBe(2);
    expect(alpha.nextVisit?.id).toBe('b');
  });

  it('ranks by overall or one category, unrated last by next visit', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    const events = [
      event('a', 't', '2026-12-05T15:00:00Z', { location: 'Unrated Later' }),
      event('b', 't', '2026-11-29T15:00:00Z', { location: 'Unrated Soon' }),
      event('c', 't', '2026-11-29T15:00:00Z', { location: 'Warm Rink' }),
      event('e', 't', '2026-11-29T15:00:00Z', { location: 'Coffee Rink' }),
    ];
    const ratings = {
      'warm rink': rating('Warm Rink', { warmth: 5, coffee: 2 }),
      'coffee rink': rating('Coffee Rink', { warmth: 1, coffee: 5, food: 4 }),
    };
    const rinks = summarizeRinks(events, ratings, now);
    expect(rankRinks(rinks).map((r) => r.name)).toEqual(['Warm Rink', 'Coffee Rink', 'Unrated Soon', 'Unrated Later']); // 3.5 vs 3.33;
    expect(rankRinks(rinks, 'warmth').map((r) => r.name).slice(0, 2)).toEqual(['Warm Rink', 'Coffee Rink']);
    expect(rinks.find((r) => r.name === 'Coffee Rink')!.overall).toBeCloseTo(10 / 3);
  });

  it('gives a heads-up from low scores', () => {
    expect(rinkTip(rating('x', { warmth: 1, coffee: 2, food: 5 }))).toBe('cold stands — bring blankets · bring your own coffee');
    expect(rinkTip(rating('x', { warmth: 4 }))).toBeUndefined();
  });

  it('folds a named sheet into its building', () => {
    const events = [
      event('a', 't', '2026-11-30T22:00:00Z', { location: 'Alpha Ice Complex' }),
      event('b', 't', '2026-12-01T22:00:00Z', { location: 'Alpha Ice Complex - Europe Surface' }),
      event('c', 't', '2026-12-02T22:00:00Z', { location: 'Ice Castle Arena' }),
    ];
    const rinks = summarizeRinks(events, {}, new Date('2026-11-28T00:00:00Z'));
    expect(rinks.map((r) => r.name).sort()).toEqual(['Alpha Ice Complex', 'Ice Castle Arena']);
    expect(rinks.find((r) => r.name === 'Alpha Ice Complex')!.visits).toBe(2);
    expect(rinkResolver(events, {})('Alpha Ice Complex - Europe Surface')).toBe('alpha ice complex');
  });

  it('puts rinks with no upcoming visit after ones coming up', () => {
    const now = new Date('2026-11-28T00:00:00Z');
    const events = [
      event('old', 't', '2026-11-20T22:00:00Z', { location: 'Past Rink' }),
      event('new', 't', '2026-11-30T22:00:00Z', { location: 'Soon Rink' }),
    ];
    expect(rankRinks(summarizeRinks(events, {}, now)).map((r) => r.name)).toEqual(['Soon Rink', 'Past Rink']);
  });
});
