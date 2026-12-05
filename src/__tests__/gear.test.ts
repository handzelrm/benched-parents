import { DEFAULT_GEAR, itemsFor, packedCount, readLists } from '../lib/gear';

describe('gear', () => {
  it('reads saved lists, falling back to defaults', () => {
    expect(readLists(null)).toEqual(DEFAULT_GEAR);
    expect(readLists({ game: ['Skates', 3] }).game).toEqual(['Skates']);
    expect(readLists({ game: ['Skates'] }).practice).toEqual(DEFAULT_GEAR.practice);
  });
  it('marks the jersey home or away and counts what is packed', () => {
    const items = itemsFor({ kind: 'game', homeAway: 'away' }, DEFAULT_GEAR);
    expect(items[0]).toBe('Jersey (away)');
    expect(itemsFor({ kind: 'game' }, DEFAULT_GEAR)[0]).toBe('Jersey');
    expect(packedCount(items, ['Jersey (away)', 'Socks', 'Gone'])).toBe(2);
  });
});
