import type { ProviderId, SportEvent, Team } from '../domain/types';
import { classify, normalizeFeedUrl, parseIcs } from '../lib/ics';
import { ProviderError, type ProviderAdapter } from './types';

/**
 * Schedule-only adapter backed by a team's calendar subscription link.
 * Used for GameChanger (no public API) and as a no-approval-needed option for TeamSnap.
 *
 * Account config: { feedUrl, teamName, sport? }
 */
export function calendarFeedAdapter(source: ProviderId): ProviderAdapter {
  return {
    capabilities: { schedule: true, chatRead: false, chatSend: false, rsvp: false },

    async fetchTeams({ account }) {
      return [{
        id: `${account.id}:team`,
        accountId: account.id,
        provider: source,
        remoteId: 'team',
        name: account.config.teamName || account.label,
        sport: account.config.sport,
      }];
    },

    async fetchEvents({ account }, teams, range) {
      const url = normalizeFeedUrl(account.config.feedUrl ?? '');
      if (!url) throw new ProviderError('No calendar link saved for this team.');
      const res = await fetch(url);
      if (!res.ok) throw new ProviderError(`Calendar link returned ${res.status}.`);
      const team: Team = teams[0];
      return parseIcs(await res.text())
        .filter((e) => e.status !== 'CANCELLED')
        .filter((e) => e.start <= range.to && (e.end ?? e.start) >= range.from)
        .map<SportEvent>((e) => {
          const c = classify(e.summary);
          return {
            id: `${account.id}:${e.uid}`,
            accountId: account.id,
            teamId: team.id,
            provider: source,
            remoteId: e.uid,
            title: e.summary,
            kind: c.kind,
            opponent: c.opponent,
            homeAway: c.homeAway,
            start: e.start.toISOString(),
            end: e.end?.toISOString(),
            allDay: e.allDay,
            location: e.location,
            notes: e.description,
          };
        });
    },
  };
}
