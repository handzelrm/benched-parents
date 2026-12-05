import type { ProviderId } from '../domain/types';

/**
 * Calendar subscription links that reach Benched Parents from outside the typed box: the Paste
 * button, or a webcal:// link opened from another app (GameChanger's or TeamSnap's "Sync to
 * Calendar"), which Android can hand to Benched Parents.
 */

const LINK_RE = /^(webcals?|https?):\/\/\S+$/i;

/** Every calendar-looking link in some text (one per line, or separated by spaces or commas), deduped. */
export function extractCalendarLinks(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((x) => x.trim().replace(/[)>\].]+$/, '')).filter((x) => LINK_RE.test(x)))];
}

/** True for a webcal:// link Android opened Benched Parents with. */
export const isWebcalLink = (path: string) => /^webcals?:\/\/\S+/i.test(path);

/** Which connect screen a feed belongs on, from its host. */
export function providerForFeed(url: string): ProviderId {
  const host = url.replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0].toLowerCase();
  if (/(^|\.)gc\.com$|gamechanger/.test(host)) return 'gamechanger';
  if (/(^|\.)teamsnap\.com$/.test(host)) return 'teamsnap';
  return 'ics';
}

/** The screen that adds the team for an opened webcal:// link. */
export const connectRouteFor = (url: string) =>
  `/connect/${providerForFeed(url)}?link=${encodeURIComponent(url)}`;

/** Adds new links to what's already in the box, one per line. */
export function addLinks(text: string, links: string[]): string {
  const have = new Set(extractCalendarLinks(text));
  const fresh = links.filter((l) => !have.has(l));
  return [text.trim(), ...fresh].filter(Boolean).join('\n');
}
