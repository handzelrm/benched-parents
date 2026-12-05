jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import {
  draftProblem, isOpen, matchesFor, openSeats, postHeadline, replyLine, shareLeg, sortPosts, statusLine, type CarpoolPost,
} from '../lib/carpoolBoard';

const post = (p: Partial<CarpoolPost>): CarpoolPost => ({
  id: 'p', teamKey: 'teamsnap:1', kind: 'need', direction: 'round', seats: 1, closed: false, postedBy: 'u1',
  createdAt: '2026-11-30T00:00:00Z', replies: [], ...p,
});

describe('carpool board', () => {
  it('describes posts and replies', () => {
    expect(postHeadline(post({ kind: 'need', seats: 2, direction: 'round' }))).toBe('Needs a ride for 2 kids · both ways');
    expect(postHeadline(post({ kind: 'offer', seats: 1, direction: 'from' }))).toBe('Has 1 seat · home');
    expect(replyLine('need', { seats: 1, direction: 'to' })).toBe('Can take 1 kid · there');
    expect(replyLine('offer', { seats: 2, direction: 'round' })).toBe('Wants seats for 2 kids · both ways');
  });

  it('counts what is still open on each leg', () => {
    const p = post({ kind: 'offer', seats: 3, direction: 'round', replies: [
      { userId: 'a', seats: 2, direction: 'to', createdAt: '' },
      { userId: 'b', seats: 1, direction: 'round', createdAt: '' },
    ] });
    expect(openSeats(p)).toEqual({ to: 0, from: 2 });
    expect(statusLine(p)).toBe('Open: 2 seats home');
    expect(isOpen(p)).toBe(true);

    const covered = post({ kind: 'need', seats: 1, direction: 'round', replies: [{ userId: 'a', seats: 1, direction: 'round', createdAt: '' }] });
    expect(isOpen(covered)).toBe(false);
    expect(statusLine(covered)).toBe('Covered');
    expect(statusLine(post({ seats: 2 }))).toBe('Still needs: 2 kids both ways');
    expect(statusLine(post({ closed: true }))).toBe('Sorted');
  });

  it('matches requests with offers that share a leg, same team and event', () => {
    const need = post({ id: 'n', kind: 'need', direction: 'from', eventKey: 'e1' });
    const all = [
      need,
      post({ id: 'o1', kind: 'offer', direction: 'round', eventKey: 'e1', postedBy: 'u2' }),
      post({ id: 'o2', kind: 'offer', direction: 'to', eventKey: 'e1', postedBy: 'u3' }), // wrong leg
      post({ id: 'o3', kind: 'offer', direction: 'from', eventKey: 'e2', postedBy: 'u4' }), // other event
      post({ id: 'o4', kind: 'offer', direction: 'from', postedBy: 'u5' }), // general team offer
      post({ id: 'o5', kind: 'offer', direction: 'from', eventKey: 'e1', postedBy: 'u6', teamKey: 'teamsnap:2' }), // other team
      post({ id: 'o6', kind: 'offer', direction: 'from', eventKey: 'e1', postedBy: 'u7', closed: true }),
      post({ id: 'o7', kind: 'offer', direction: 'from', eventKey: 'e1', postedBy: 'u1' }), // your own
    ];
    expect(matchesFor(need, all).map((p) => p.id)).toEqual(['o1', 'o4']);
    expect(shareLeg('round', 'to')).toBe(true);
    expect(shareLeg('to', 'from')).toBe(false);
  });

  it('checks drafts and sorts open, soonest first', () => {
    const d = { teamKey: 't', kind: 'need' as const, direction: 'to' as const, seats: 1, note: '' };
    expect(draftProblem(d)).toBeUndefined();
    expect(draftProblem({ ...d, seats: 0 })).toMatch(/1 and 8/);
    expect(draftProblem({ ...d, teamKey: '' })).toMatch(/team/);
    const sorted = sortPosts([
      post({ id: 'late', eventStart: '2026-12-05T00:00:00Z' }),
      post({ id: 'closed', eventStart: '2026-12-01T00:00:00Z', closed: true }),
      post({ id: 'soon', eventStart: '2026-12-02T00:00:00Z' }),
    ]);
    expect(sorted.map((p) => p.id)).toEqual(['soon', 'late', 'closed']);
  });
});
