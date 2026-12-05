import { classify, normalizeFeedUrl, parseCalendarName, parseIcs } from '../lib/ics';

const FEED = [
  'BEGIN:VCALENDAR',
  'X-WR-CALNAME:8U Blue Smith',
  'BEGIN:VEVENT',
  'UID:abc',
  'SUMMARY:Game vs Tigers\\, Gold',
  'DTSTART:20261205T150000Z',
  'DTEND:20261205T163000Z',
  'LOCATION:Rink 2\\nMain St',
  'DESCRIPTION:Arrive 30 min early. Wear a long description that is folded',
  '  onto two lines',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:Team party',
  'DTSTART;VALUE=DATE:20261212',
  'STATUS:CANCELLED',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseIcs', () => {
  const [game, party] = parseIcs(FEED);

  it('reads UTC times, escapes and folded lines', () => {
    expect(game.uid).toBe('abc');
    expect(game.summary).toBe('Game vs Tigers, Gold');
    expect(game.start.toISOString()).toBe('2026-12-05T15:00:00.000Z');
    expect(game.end?.toISOString()).toBe('2026-12-05T16:30:00.000Z');
    expect(game.location).toBe('Rink 2\nMain St');
    expect(game.description).toBe('Arrive 30 min early. Wear a long description that is folded onto two lines');
  });

  it('reads all-day dates, status, and makes a uid when missing', () => {
    expect(party.allDay).toBe(true);
    expect(party.start.getFullYear()).toBe(2026);
    expect(party.status).toBe('CANCELLED');
    expect(party.uid).toBe(`Team party-${party.start.getTime()}`);
  });
});

describe('classify', () => {
  it.each([
    ['Practice', { kind: 'practice' }],
    ['Game vs Tigers', { kind: 'game', opponent: 'Tigers', homeAway: 'home' }],
    ['Game @ Hawks', { kind: 'game', opponent: 'Hawks', homeAway: 'away' }],
    ['Thanksgiving Tournament', { kind: 'game' }],
    ['Team photos', { kind: 'event' }],
  ])('%s', (title, expected) => expect(classify(title)).toEqual(expected));
});

describe('feed helpers', () => {
  it('reads the calendar name', () => expect(parseCalendarName(FEED)).toBe('8U Blue Smith'));
  it('turns webcal links into https', () => {
    expect(normalizeFeedUrl(' webcal://example.com/team.ics ')).toBe('https://example.com/team.ics');
  });
});
