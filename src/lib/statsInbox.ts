import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StatsLink } from './statsLinks';

/**
 * Stats files handed to Benched Parents by Android ("Open with Benched Parents" on a downloaded GameSheet
 * export). Before opening GameSheet's export page, Benched Parents remembers which team asked, so the
 * file that comes back is imported into that team without asking.
 */

const TARGET_KEY = 'sideline:stats:importTarget';
/** How long after opening the export page a file is still assumed to be for that team. */
export const TARGET_TTL_MS = 2 * 60 * 60 * 1000;

/** True for a file Android handed to the app (content:// or file://), rather than an app link. */
export const isIncomingFile = (path: string) => /^(content|file):\/\//i.test(path);

const routed = new Set<string>();
/** The import screen for a file Android handed over; undefined if that file was already routed. */
export function importRouteFor(path: string): string | undefined {
  if (routed.has(path)) return undefined;
  routed.add(path);
  return `/import-stats?file=${encodeURIComponent(path)}`;
}

export async function setImportTarget(teamId: string, now = Date.now()) {
  await AsyncStorage.setItem(TARGET_KEY, JSON.stringify({ teamId, at: now }));
}

/** The team that last opened an export page, if that was recent. */
export async function getImportTarget(now = Date.now()): Promise<string | undefined> {
  try {
    const t = JSON.parse((await AsyncStorage.getItem(TARGET_KEY)) ?? 'null');
    return t && now - t.at < TARGET_TTL_MS ? t.teamId : undefined;
  } catch {
    return undefined;
  }
}

export const clearImportTarget = () => AsyncStorage.removeItem(TARGET_KEY);

/** The GameSheet player (or goalie) stats page among a team's links. */
export function exportPage(links: StatsLink[], kind: 'players' | 'goalies'): string | undefined {
  return links.find((l) => new RegExp(`gamesheetstats\\.com/seasons/\\d+/${kind}(\\?|$)`).test(l.url))?.url;
}

const TEAM_PAGE_RE = /^https:\/\/(?:www\.)?gamesheetstats\.com\/seasons\/\d+\/teams\/\d+/i;

/** True for one team's own GameSheet page (seasons/<season>/teams/<team>). */
export const isGameSheetTeamPage = (url: string) => TEAM_PAGE_RE.test(url);

/** The saved team page among a team's links. */
export const teamPage = (links: StatsLink[]) => links.find((l) => isGameSheetTeamPage(l.url));

/** The division standings page, where the parent picks their team. */
export const standingsPage = (links: StatsLink[]) =>
  links.find((l) => /gamesheetstats\.com\/seasons\/\d+\/standings(\?|$)/.test(l.url))?.url;

/** Saves [url] as the team's page, first in the list, replacing an earlier team page. */
export function withTeamPage(links: StatsLink[], url: string, teamName: string): StatsLink[] {
  const division = links.find((l) => /gamesheetstats\.com/.test(l.url))?.label.split(' · ')[0];
  const label = `${teamName} · Team stats${division ? ` (${division})` : ''}`;
  return [{ label, url }, ...links.filter((l) => !isGameSheetTeamPage(l.url))];
}
