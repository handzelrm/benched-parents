jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { bundle, carpoolNews, seenOf } from '../lib/carpoolAlerts';
import type { CarpoolPost } from '../lib/carpoolBoard';

const post = (p: Partial<CarpoolPost>): CarpoolPost => ({
  id: 'p', teamKey: 't', kind: 'need', direction: 'round', seats: 1, closed: false, postedBy: 'other',
  username: 'jane', createdAt: '2026-12-01T00:00:00Z', replies: [], ...p,
});

describe('carpool alerts', () => {
  it('records on the first check without alerting', () => {
    expect(carpoolNews([post({})], 'me', undefined, () => 'NH10U-2')).toEqual([]);
  });

  it('alerts on new open posts by others and new replies to mine, once', () => {
    const before = [post({ id: 'old' }), post({ id: 'mine', postedBy: 'me', replies: [] })];
    const seen = seenOf(before);
    const now = [
      ...before.slice(0, 1),
      post({ id: 'mine', postedBy: 'me', replies: [{ userId: 'bob', username: 'bob', seats: 1, direction: 'to', createdAt: 'x' }] }),
      post({ id: 'new', kind: 'offer', seats: 2 }),
      post({ id: 'closed', closed: true }),
      post({ id: 'myNew', postedBy: 'me' }),
    ];
    const a = carpoolNews(now, 'me', seen, () => 'NH10U-2');
    expect(a.map((x) => x.title)).toEqual(['bob answered your carpool post', 'Seats offered · NH10U-2']);
    expect(a[1].body).toContain('jane: Has 2 seats · both ways');
    expect(carpoolNews(now, 'me', seenOf(now), () => 'NH10U-2')).toEqual([]);
  });

  it('bundles many', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ title: `t${i}`, body: '', url: '/carpool' }));
    expect(bundle(many)).toHaveLength(1);
    expect(bundle(many.slice(0, 2))).toHaveLength(2);
  });
});
