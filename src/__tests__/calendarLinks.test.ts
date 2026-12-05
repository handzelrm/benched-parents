import { addLinks, connectRouteFor, extractCalendarLinks, isWebcalLink, providerForFeed } from '../lib/calendarLinks';

describe('calendar links', () => {
  it('pulls links out of copied text', () => {
    expect(extractCalendarLinks('Subscribe: webcal://api.team-manager.gc.com/ics/abc.ics\nthanks')).toEqual(['webcal://api.team-manager.gc.com/ics/abc.ics']);
    expect(extractCalendarLinks('https://a.com/x.ics, https://a.com/x.ics (https://b.com/y.ics)')).toEqual(['https://a.com/x.ics']);
    expect(extractCalendarLinks('no links here')).toEqual([]);
  });
  it('knows a webcal link', () => {
    expect(isWebcalLink('webcal://ical-cdn.teamsnap.com/team_schedule/1.ics')).toBe(true);
    expect(isWebcalLink('sideline://oauth?code=1')).toBe(false);
  });
  it('picks the provider from the host', () => {
    expect(providerForFeed('webcal://api.team-manager.gc.com/ics-calendar-documents/user/x.ics')).toBe('gamechanger');
    expect(providerForFeed('webcal://ical-cdn.teamsnap.com/team_schedule/1.ics')).toBe('teamsnap');
    expect(providerForFeed('https://league.example.org/cal.ics')).toBe('ics');
    expect(providerForFeed('https://notgc.com.evil.org/x.ics')).toBe('ics');
  });
  it('routes to the connect screen with the link', () => {
    expect(connectRouteFor('webcal://ical-cdn.teamsnap.com/a.ics')).toBe('/connect/teamsnap?link=webcal%3A%2F%2Fical-cdn.teamsnap.com%2Fa.ics');
  });
  it('adds new links without repeating', () => {
    expect(addLinks('webcal://a/1', ['webcal://a/1', 'webcal://a/2'])).toBe('webcal://a/1\nwebcal://a/2');
    expect(addLinks('', ['webcal://a/1'])).toBe('webcal://a/1');
  });
});
