import { parseDuration } from '../lib/roads';

jest.mock('../../modules/sideline-notifications', () => ({ NotificationCapture: { signingSha1: () => null } }));

describe('roads', () => {
  it('reads Google durations', () => {
    expect(parseDuration('7680s')).toBe(7680);
    expect(parseDuration('12.5s')).toBe(12.5);
    expect(parseDuration(undefined)).toBeUndefined();
    expect(parseDuration('PT2H')).toBeUndefined();
  });
});
