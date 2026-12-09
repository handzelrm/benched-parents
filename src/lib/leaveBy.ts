import type { EventKind, SportEvent } from '../domain/types';

/**
 * "Leave by" times: start − how early to arrive − drive time. Arrive-early is set per kind of event
 * (games 60, practices 30 by default), or the team's own arrival time when TeamSnap has one. Drive
 * time is what you set for a rink, else Google's road time from home, else an estimate (straight-line
 * distance with a road factor and speeds that rise with distance), else a default.
 */
export interface LeavePrefs {
  on: boolean;
  early: Record<EventKind, number>;
  /** Use TeamSnap's "arrive N minutes early" when the event has it. */
  useTeamTime: boolean;
  /** Minutes before the leave time to send the reminder (0 = at leave time). */
  remindBefore: number;
  defaultDrive: number;
  home?: Home;
}

export interface Home {
  lat: number;
  lng: number;
  /** The address the parent typed, or "Current location". */
  label?: string;
  /** "City, ST" around home, added to rink names that come without an address. */
  area?: string;
}

const US_STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
  'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};

/** "Bethel Park, PA 15102" from a geocoder match; US state names shortened. */
export function placeLine(a: { city?: string | null; state?: string | null; zip?: string | null }): string {
  const state = a.state ? US_STATES[a.state.trim().toLowerCase()] ?? a.state.trim() : undefined;
  const right = [state, a.zip?.trim()].filter(Boolean).join(' ');
  return [a.city?.trim(), right].filter(Boolean).join(', ');
}

export const DEFAULT_LEAVE: LeavePrefs = {
  on: false, early: { game: 60, practice: 30, event: 15 }, useTeamTime: true, remindBefore: 15, defaultDrive: 20,
};

export const EARLY_CHOICES = [0, 10, 15, 30, 45, 60, 90];
export const REMIND_CHOICES = [0, 10, 15, 30];
export const DRIVE_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90];

export function readLeavePrefs(raw: string | null): LeavePrefs {
  try {
    const p = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_LEAVE, ...p, early: { ...DEFAULT_LEAVE.early, ...(p.early ?? {}) } };
  } catch {
    return DEFAULT_LEAVE;
  }
}

export interface LatLng { lat: number; lng: number }

/** Where a rink was found: its position and "Town, ST", to show on the event. */
export interface RinkSpot extends LatLng {
  place?: string;
  /** Google's road time and distance from home, when it could be fetched. */
  road?: { minutes: number; km: number };
}

/** Road minutes plus 5 to park, rounded up to the next 5. */
export const roadDriveMinutes = (roadMinutes: number) => Math.max(5, Math.ceil((roadMinutes + 5) / 5) * 5);

export function distanceKm(a: LatLng, b: LatLng): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Drive minutes from straight-line distance. Roads run ~1.3× longer; the first 3 km are slow local
 * streets (~30 km/h), the next 12 km main roads (~50 km/h), the rest highway (~85 km/h); plus 5 min
 * to park. Rounded to the nearest 5, at least 5.
 */
export function estimateDrive(km: number): number {
  const road = km * 1.3;
  const local = Math.min(road, 3), main = Math.min(Math.max(road - 3, 0), 12), highway = Math.max(road - 15, 0);
  const minutes = (local / 30 + main / 50 + highway / 85) * 60 + 5;
  return Math.max(5, Math.round(minutes / 5) * 5);
}

/** A rink this far from home is almost certainly a wrong address match, not a real drive. */
export const MAX_RINK_KM = 400;

/** The rink part of a schedule location, without the sheet or rink number ("- Rink 2"). */
function rinkPart(location: string): string[] {
  const parts = location.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length) {
    parts[0] = parts[0]
      .replace(/\s*[-–—(]\s*(rink|sheet|pad|surface)\s*#?\s*[\w]+\)?\s*$/i, '')
      .replace(/\b(rink|sheet|pad)\s*#?\s*\d+\b/gi, '')
      .trim() || parts[0];
  }
  return parts;
}

/** True when a schedule location carries a street address or town, not just a rink name. */
export const hasAddress = (location: string) => {
  const parts = rinkPart(location);
  return parts.length > 1 || /\d/.test(parts[0] ?? '');
};

/**
 * What to look a rink up by: its location without the sheet number, and with the home area added
 * when asked (used first for name-only rinks, so "Ice Line" finds the one nearby).
 */
export function geocodeQuery(location: string, area?: string): string {
  const parts = rinkPart(location);
  if (!parts.length) return location.trim();
  return hasAddress(location) || !area ? parts.join(', ') : `${parts[0]}, ${area}`;
}

/** True when a geocoder match is named after the rink (shares a distinctive word with it). */
export function namesRink(location: string, m: { name?: string | null }): boolean {
  const words = (x: string) => new Set(x.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.has(w)));
  const want = words(rinkPart(location)[0] ?? '');
  return !!m.name && [...words(m.name)].some((w) => want.has(w));
}

type Match = { street?: string | null; name?: string | null };

/**
 * Which lookup to trust for a name-only rink. Searching "<rink>, <home town>" finds the nearby rink
 * of that name, but when the geocoder doesn't know it, it returns something else near home (the
 * town, or any street), which made Barons Bus Arena in Cleveland look 12 miles away. So the
 * near-home result counts only when it's named after the rink; otherwise the rink's name searched
 * on its own, which is what a map search does.
 */
export function pickRinkMatch<T extends Match>(location: string, nearHome: T | undefined, anywhere: T | undefined): T | undefined {
  if (nearHome && namesRink(location, nearHome)) return nearHome;
  if (anywhere) return anywhere;
  return undefined;
}
const GENERIC = new Set(['the', 'ice', 'arena', 'rink', 'center', 'centre', 'complex', 'sports', 'skating', 'and', 'park', 'club', 'community', 'rec', 'recreation']);

export function arriveEarly(e: Pick<SportEvent, 'kind' | 'arriveMinutesEarly'>, p: LeavePrefs): { minutes: number; fromTeam: boolean } {
  // TeamSnap sends 0 when the team hasn't set an arrival time, so only a positive time counts.
  if (p.useTeamTime && typeof e.arriveMinutesEarly === 'number' && e.arriveMinutesEarly > 0) return { minutes: e.arriveMinutesEarly, fromTeam: true };
  return { minutes: p.early[e.kind] ?? 0, fromTeam: false };
}

export type DriveSource = 'set' | 'road' | 'estimate' | 'default';

export function driveFor(rinkKey: string | undefined, p: LeavePrefs, set: Record<string, number>, coords: Record<string, RinkSpot | null>):
  { minutes: number; source: DriveSource; km?: number; place?: string } {
  if (rinkKey && typeof set[rinkKey] === 'number') return { minutes: set[rinkKey], source: 'set' };
  const c = rinkKey ? coords[rinkKey] : undefined;
  if (p.home && c?.road) return { minutes: roadDriveMinutes(c.road.minutes), source: 'road', km: c.road.km, place: c.place };
  const km = p.home && c ? distanceKm(p.home, c) : undefined;
  if (km !== undefined && km <= MAX_RINK_KM) return { minutes: estimateDrive(km), source: 'estimate', km, place: c?.place };
  return { minutes: p.defaultDrive, source: 'default' };
}

export interface LeavePlan { leaveAt: Date; arriveAt: Date; early: number; fromTeam: boolean; drive: number; driveSource: DriveSource; km?: number; place?: string }

export function leavePlan(e: SportEvent, p: LeavePrefs, drive: { minutes: number; source: DriveSource; km?: number; place?: string }): LeavePlan {
  const start = new Date(e.start).getTime();
  const { minutes: early, fromTeam } = arriveEarly(e, p);
  const arriveAt = new Date(start - early * 60000);
  return { arriveAt, leaveAt: new Date(arriveAt.getTime() - drive.minutes * 60000), early, fromTeam, drive: drive.minutes, driveSource: drive.source, km: drive.km, place: drive.place };
}

/** Events that get a reminder: timed, not declined, starting within the horizon, reminder still ahead. */
export function remindable(events: SportEvent[], now: Date, days = 7): SportEvent[] {
  const end = now.getTime() + days * 86400000;
  return events.filter((e) => !e.allDay && e.rsvp !== 'no' && new Date(e.start).getTime() > now.getTime() && new Date(e.start).getTime() <= end);
}
