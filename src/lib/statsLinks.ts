/** A link to stats on another site (league stats, GameSheet, rankings), saved by the parent. */
export interface StatsLink { label: string; url: string }

/** Known hockey stats sites, by host, for a friendly label. */
const KNOWN: [RegExp, string][] = [
  [/(^|\.)gamesheetstats\.com$/, 'GameSheet'],
  [/(^|\.)gamesheet\.app$/, 'GameSheet'],
  [/(^|\.)myhockeyrankings\.com$/, 'MyHockey Rankings'],
  [/(^|\.)hockeytech\.com$/, 'HockeyTech'],
  [/(^|\.)pointstreak\.com$/, 'Pointstreak'],
  [/(^|\.)sportsengine\.com$/, 'SportsEngine'],
  [/(^|\.)sportngin\.com$/, 'SportsEngine'],
  [/(^|\.)crossbar\.org$/, 'Crossbar'],
  [/(^|\.)leagueapps\.com$/, 'LeagueApps'],
  [/(^|\.)teamsnap\.com$/, 'TeamSnap'],
  [/(^|\.)gc\.com$/, 'GameChanger'],
];

/** A web address the user typed or pasted, as an https URL; undefined if it isn't one. */
export function normalizeUrl(input: string): string | undefined {
  const t = input.trim();
  if (!t || /\s/.test(t)) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** "GameSheet" for gamesheetstats.com, else the site name ("pahl.org"). */
export function labelFor(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return KNOWN.find(([re]) => re.test(host))?.[1] ?? host;
  } catch {
    return 'Stats';
  }
}

export const playerStatsKey = (teamId: string, memberId: string) => `${teamId}|${memberId}`;
