import type { ProviderId } from '../domain/types';
import { calendarFeedAdapter } from './calendarFeed';
import { demoAdapter } from './demo';
import { teamsnapAdapter } from './teamsnap';
import type { ProviderAdapter } from './types';

/**
 * Which adapter serves an account. A TeamSnap account connected by calendar link
 * (config.mode === 'feed') uses the feed adapter instead of the API.
 */
export function adapterFor(provider: ProviderId, mode?: string): ProviderAdapter {
  switch (provider) {
    case 'demo': return demoAdapter;
    case 'teamsnap': return mode === 'feed' ? calendarFeedAdapter('teamsnap') : teamsnapAdapter;
    // GameChanger has no public API; schedules come from each team's calendar sync link.
    case 'gamechanger': return calendarFeedAdapter('gamechanger');
    case 'ics': return calendarFeedAdapter('ics');
  }
}

/** Where "Open in app" sends people when a source can't be replied to in-app. */
export const EXTERNAL_URL: Record<ProviderId, string | undefined> = {
  teamsnap: 'https://go.teamsnap.com',
  gamechanger: 'https://web.gc.com',
  ics: undefined,
  demo: undefined,
};
