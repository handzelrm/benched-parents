import type { SportEvent } from '../domain/types';

/** What parents rate a rink on. Every score is 1–5 stars, where 5 is best for families. */
export const RINK_CATEGORIES = [
  { key: 'bathrooms', label: 'Bathrooms', icon: 'water-outline', hint: 'Clean, enough of them, near the stands' },
  { key: 'food', label: 'Food', icon: 'fast-food-outline', hint: 'Snack bar or restaurant, open during games' },
  { key: 'coffee', label: 'Coffee', icon: 'cafe-outline', hint: 'Good coffee on site or close by' },
  { key: 'lockerRooms', label: 'Locker rooms', icon: 'shirt-outline', hint: 'Space, cleanliness, easy to find' },
  { key: 'warmth', label: 'Warm stands', icon: 'thermometer-outline', hint: '1 = freezing, bring blankets · 5 = comfortable' },
  { key: 'seating', label: 'Seating & view', icon: 'eye-outline', hint: 'Enough seats, can see the whole ice' },
  { key: 'parking', label: 'Parking', icon: 'car-outline', hint: 'Easy, close, free' },
  { key: 'proShop', label: 'Pro shop', icon: 'construct-outline', hint: 'Skate sharpening, tape, laces' },
  // 'signal' was "Cell & Wi-Fi" before 1.2.2; earlier scores now count as cell signal.
  { key: 'signal', label: 'Cell signal', icon: 'cellular-outline', hint: 'Can you call and text from the stands' },
  { key: 'wifi', label: 'Wi-Fi', icon: 'wifi-outline', hint: 'Free Wi-Fi good enough to stream the game' },
] as const;

export type RinkCategory = (typeof RINK_CATEGORIES)[number]['key'];

export interface RinkRating {
  /** Display name, as it appears in the schedule. */
  name: string;
  scores: Partial<Record<RinkCategory, number>>;
  notes?: string;
  updatedAt: string;
}

export interface RinkSummary {
  key: string;
  name: string;
  rating?: RinkRating;
  /** Average of the categories rated, or undefined if none. */
  overall?: number;
  /** Events at this rink in Benched Parents' schedule window. */
  visits: number;
  nextVisit?: SportEvent;
}

/**
 * One key per rink, from an event location. Ignores case, spacing, punctuation and the sheet or rink
 * number ("Alpha Ice Complex - Rink 2" and "alpha ice complex" are the same rink), and anything after
 * the first comma, which is usually the street address.
 */
export function rinkKey(location: string | undefined): string | undefined {
  if (!location) return undefined;
  const k = location
    .split(',')[0]
    .toLowerCase()
    .replace(/\s*[-–—(]\s*(rink|sheet|pad)\s*#?\s*(\d+|[a-z]|north|south|east|west|main|olympic|nhl)\)?\s*$/i, '')
    .replace(/\b(rink|sheet|pad)\s*#?\s*\d+\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return k || undefined;
}

/** Display name for a rink: the location up to the first comma. */
export const rinkName = (location: string) => location.split(',')[0].trim();

export function overall(r: RinkRating | undefined): number | undefined {
  const vals = Object.values(r?.scores ?? {}).filter((v): v is number => typeof v === 'number' && v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
}

/** Every rink on the schedule, plus rated ones no longer on it. */
/**
 * Folds a rink's named sheets into the building: a key that is another key plus more words
 * ("alpha ice complex europe surface" → "alpha ice complex") becomes that shorter key.
 */
export function buildingKeys(keys: Iterable<string>): Map<string, string> {
  const all = [...new Set(keys)].sort((a, b) => a.length - b.length);
  const out = new Map<string, string>();
  for (const k of all) {
    const parent = all.find((p) => p.length < k.length && k.startsWith(p + ' ') && p.split(' ').length >= 2);
    out.set(k, parent ? out.get(parent) ?? parent : k);
  }
  return out;
}

/** Builds a location → rink (building) key lookup for these events and ratings. */
export function rinkResolver(events: SportEvent[], ratings: Record<string, RinkRating>): (location?: string) => string | undefined {
  const building = buildingKeys([...events.map((e) => rinkKey(e.location)).filter((k): k is string => !!k), ...Object.keys(ratings)]);
  return (location) => { const k = rinkKey(location); return k && (building.get(k) ?? k); };
}

export function summarizeRinks(events: SportEvent[], ratings: Record<string, RinkRating>, now = new Date()): RinkSummary[] {
  const map = new Map<string, RinkSummary>();
  const building = buildingKeys([...events.map((e) => rinkKey(e.location)).filter((k): k is string => !!k), ...Object.keys(ratings)]);
  for (const e of [...events].sort((a, b) => a.start.localeCompare(b.start))) {
    const raw = rinkKey(e.location);
    const key = raw && building.get(raw);
    if (!key) continue;
    const name = rinkName(e.location!);
    const r = map.get(key) ?? { key, name, visits: 0 };
    if (name.length < r.name.length) r.name = name; // the building's own name, not a sheet's
    r.visits++;
    if (!r.nextVisit && new Date(e.start) >= now) r.nextVisit = e;
    map.set(key, r);
  }
  for (const [key, rating] of Object.entries(ratings)) {
    if (!map.has(key) && building.get(key) === key) map.set(key, { key, name: rating.name, visits: 0 });
  }
  for (const r of map.values()) {
    r.rating = ratings[r.key];
    r.overall = overall(r.rating);
    if (r.rating?.name) r.name = r.rating.name;
  }
  return [...map.values()];
}

/** Other parents' average for a rink (see lib/rinkShare). */
export interface RinkAverage { parents: number; overall?: number; scores: Partial<Record<RinkCategory, number>> }

/** Your score for [by], or the parents' average when you haven't rated it. */
export function rinkScore(r: RinkSummary, by: 'overall' | RinkCategory, community?: RinkAverage): number | undefined {
  const mine = by === 'overall' ? r.overall : r.rating?.scores[by];
  return mine ?? (by === 'overall' ? community?.overall : community?.scores[by]);
}

/**
 * Ranked best first by [by] ('overall' or one category): your rating, else other parents' average.
 * Rinks without that score go last, ordered by next visit (soonest first) and then by how often
 * you're there, so unrated rinks coming up are easy to find and rate.
 */
export function rankRinks(rinks: RinkSummary[], by: 'overall' | RinkCategory = 'overall', community: Record<string, RinkAverage> = {}): RinkSummary[] {
  const score = (r: RinkSummary) => rinkScore(r, by, community[r.key]);
  return [...rinks].sort((a, b) => {
    const sa = score(a), sb = score(b);
    if (sa !== undefined && sb !== undefined && sa !== sb) return sb - sa;
    if ((sa === undefined) !== (sb === undefined)) return sa === undefined ? 1 : -1;
    const na = a.nextVisit?.start, nb = b.nextVisit?.start;
    if (na !== nb) return !na ? 1 : !nb ? -1 : na < nb ? -1 : 1;
    return b.visits - a.visits || a.name.localeCompare(b.name);
  });
}

/** A one-line heads-up for the event screen, from the lowest-rated things worth knowing. */
export function rinkTip(r: Pick<RinkRating, 'scores'> | undefined): string | undefined {
  if (!r) return undefined;
  const tips: string[] = [];
  const s = r.scores;
  if (s.warmth !== undefined && s.warmth <= 2) tips.push('cold stands — bring blankets');
  if (s.coffee !== undefined && s.coffee <= 2) tips.push('bring your own coffee');
  if (s.food !== undefined && s.food <= 2) tips.push('pack snacks');
  if (s.parking !== undefined && s.parking <= 2) tips.push('leave extra time to park');
  if (s.signal !== undefined && s.signal <= 2) tips.push('poor cell signal');
  if (s.wifi !== undefined && s.wifi <= 2) tips.push('weak or no Wi-Fi');
  return tips.length ? tips.join(' · ') : undefined;
}
