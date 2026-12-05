import type { StatsLink } from './statsLinks';

/**
 * Finding a team's league stats. Leagues publish one page per division (standings, player stats,
 * goalie stats); most hockey leagues embed GameSheet on those pages. Benched Parents reads the league's
 * public sitemap to list divisions, and the division page to find its GameSheet season and
 * division, then saves links to them. Nothing is sent to the league but plain page requests.
 */

export interface League {
  id: string;
  name: string;
  /** Short name used in link labels. */
  short: string;
  sitemap: string;
}

export const LEAGUES: League[] = [
  { id: 'pahockey', name: 'PA Hockey (PAHL)', short: 'PA Hockey', sitemap: 'https://www.pahockey.com/sitemap.xml' },
];

export type PageKind = 'standings' | 'players' | 'goalies';

export interface Division {
  /** "10u-a3", from the page address. */
  slug: string;
  /** "10U A3". */
  name: string;
  /** "10U", or undefined if the name has no age group. */
  age?: string;
  pages: Partial<Record<PageKind, string>>;
}

const PAGE_RE = /<loc>\s*(https?:\/\/[^<\s]+\/page\/show\/\d+-([a-z0-9-]+?)-(standings|player-statistics|goalie-statistics))\s*<\/loc>/gi;
const KIND: Record<string, PageKind> = { standings: 'standings', 'player-statistics': 'players', 'goalie-statistics': 'goalies' };

/** "pahl-10u-a3" → "10U A3"; "19u-g1" → "19U G1". A leading "pahl-" is the league, not the division. */
export function divisionName(slug: string): string {
  return slug
    .replace(/^pahl-/, '')
    .split('-')
    .map((w) => w.toUpperCase())
    .join(' ');
}

/** The divisions in a league sitemap: those with an age group and at least one stats page. */
export function parseDivisions(sitemapXml: string): Division[] {
  const map = new Map<string, Division>();
  for (const m of sitemapXml.matchAll(PAGE_RE)) {
    const [, url, rawSlug, kind] = m;
    const slug = rawSlug.toLowerCase().replace(/^pahl-/, '');
    const name = divisionName(slug);
    const age = ageGroup(name);
    if (!age) continue; // "division-standings", "preseason-standings"
    const d = map.get(slug) ?? { slug, name, age, pages: {} };
    d.pages[KIND[kind.toLowerCase()]] ??= url;
    map.set(slug, d);
  }
  return [...map.values()].sort(compareDivisions);
}

const LEVEL_ORDER = ['AAA', 'AA', 'A', 'B', 'G'];
function compareDivisions(a: Division, b: Division) {
  const ageA = parseInt(a.age ?? '99', 10), ageB = parseInt(b.age ?? '99', 10);
  if (ageA !== ageB) return ageA - ageB;
  const lv = (n: string) => {
    const m = n.split(' ')[1]?.match(/^([A-Z]+?)(\d*)$/);
    const i = m ? LEVEL_ORDER.indexOf(m[1]) : -1;
    return [i < 0 ? 99 : i, m?.[2] ? parseInt(m[2], 10) : 0];
  };
  const [la, na] = lv(a.name), [lb, nb] = lv(b.name);
  return la - lb || na - nb || a.name.localeCompare(b.name);
}

const NAMED_AGES: [RegExp, string][] = [
  [/\bmites?\b/i, '8U'],
  [/\bsquirts?\b/i, '10U'],
  [/\bpee\s?wees?\b/i, '12U'],
  [/\bbantams?\b/i, '14U'],
];

/** The age group in a team or division name: "NH10U-2" → "10U", "Squirt A" → "10U". */
export function ageGroup(name: string): string | undefined {
  const m = name.match(/(\d{1,2})\s*u(?![a-z])/i);
  if (m) return `${parseInt(m[1], 10)}U`;
  return NAMED_AGES.find(([re]) => re.test(name))?.[1];
}

/**
 * Divisions matching what the parent typed ("10u a3", "a3", "10U"). Every word must appear in the
 * division name; an empty search lists the team's age group first, then the rest.
 */
export function searchDivisions(divisions: Division[], query: string, teamAge?: string): Division[] {
  const words = query.toLowerCase().replace(/(\d+)\s+u\b/g, '$1u').split(/[\s,/]+/).filter(Boolean);
  const hits = divisions.filter((d) => {
    const parts = d.name.toLowerCase().split(' ');
    return words.every((w) => parts.some((p) => p === w || (w.length >= 2 && p.startsWith(w))));
  });
  if (!teamAge) return hits;
  return [...hits.filter((d) => d.age === teamAge), ...hits.filter((d) => d.age !== teamAge)];
}

const GS_RE = /https:\/\/(?:www\.)?gamesheetstats\.com\/seasons\/(\d+)\/(standings|players|goalies|schedule|teams)([^"'\s<>]*)/i;

export interface GameSheetDivision {
  season: string;
  /** GameSheet division id, if the page filters by one. */
  division?: string;
  /** The embed's filters (game type, division), without its look-and-feel settings. */
  query: string;
}

/** The GameSheet season and division a league page embeds, or undefined if it has none. */
export function findGameSheet(html: string): GameSheetDivision | undefined {
  const m = html.replace(/&amp;/g, '&').match(GS_RE);
  if (!m) return undefined;
  const params = new URLSearchParams(m[3].replace(/^\?/, ''));
  const keep = new URLSearchParams();
  for (const [k, v] of params) if (k.startsWith('filter[')) keep.append(k, v);
  return { season: m[1], division: params.get('filter[division]') ?? undefined, query: keep.toString() };
}

export const gameSheetUrl = (gs: GameSheetDivision, page: PageKind | 'schedule') =>
  `https://gamesheetstats.com/seasons/${gs.season}/${page}${gs.query ? `?${gs.query}` : ''}`;

const PAGE_LABEL: Record<PageKind | 'schedule', string> = {
  standings: 'Standings',
  players: 'Player stats',
  goalies: 'Goalie stats',
  schedule: 'Scores & schedule',
};

/**
 * Stats links for a division. With its GameSheet season, the links open GameSheet itself (full
 * screen, sortable); otherwise they open the league's own pages.
 */
export function divisionLinks(prefix: string, gs: GameSheetDivision | undefined, pages: Partial<Record<PageKind, string>> = {}): StatsLink[] {
  const kinds: (PageKind | 'schedule')[] = gs ? ['standings', 'players', 'goalies', 'schedule'] : ['standings', 'players', 'goalies'];
  return kinds
    .map((k) => {
      const url = gs ? gameSheetUrl(gs, k) : k === 'schedule' ? undefined : pages[k];
      return url ? { label: `${prefix} · ${PAGE_LABEL[k]}`, url } : undefined;
    })
    .filter((l): l is StatsLink => !!l);
}

/** Adds [next] to [current], skipping links already saved. */
export function mergeLinks(current: StatsLink[], next: StatsLink[]): StatsLink[] {
  const have = new Set(current.map((l) => l.url));
  return [...current, ...next.filter((l) => !have.has(l.url))];
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { Accept: 'text/html,application/xml' } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}.`);
  return res.text();
}

const divisionCache = new Map<string, Promise<Division[]>>();

/** The league's divisions, fetched once per app session. */
export function loadDivisions(league: League): Promise<Division[]> {
  let p = divisionCache.get(league.id);
  if (!p) {
    p = getText(league.sitemap).then(parseDivisions);
    p.catch(() => divisionCache.delete(league.id));
    divisionCache.set(league.id, p);
  }
  return p;
}

/** Links for one division, reading its GameSheet embed from the first page that has one. */
export async function linksForDivision(league: League, d: Division): Promise<StatsLink[]> {
  let gs: GameSheetDivision | undefined;
  for (const url of [d.pages.standings, d.pages.players, d.pages.goalies]) {
    if (!url || gs) continue;
    gs = findGameSheet(await getText(url).catch(() => ''));
  }
  return divisionLinks(`${league.short} ${d.name}`, gs, d.pages);
}

/**
 * Links from any league stats page the parent pasted (like pahockey.com/stats10a3): its GameSheet
 * pages if it embeds GameSheet, else just that page.
 */
export async function linksFromPage(url: string, label: string): Promise<StatsLink[]> {
  const html = await getText(url);
  const gs = findGameSheet(html);
  const title = html.match(/<title>\s*([^<|]+?)\s*(?:[|<]|$)/i)?.[1]?.replace(/\s+(standings|player statistics|goalie statistics|stats)$/i, '');
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
  const league = LEAGUES.find((l) => host(l.sitemap) === host(url));
  const prefix = title && title.length <= 40 ? (league ? `${league.short} ${title}` : title) : label;
  return gs ? divisionLinks(prefix, gs) : [{ label: prefix, url }];
}
