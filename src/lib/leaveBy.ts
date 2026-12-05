import type { EventKind, SportEvent } from '../domain/types';

/**
 * "Leave by" times: start − how early to arrive − drive time. Arrive-early is set per kind of event
 * (games 60, practices 30 by default), or the team's own arrival time when TeamSnap has one. Drive
 * time is what you set for a rink, else an estimate from home (straight-line distance with a road
 * factor), else a default.
 */
export interface LeavePrefs {
  on: boolean;
  early: Record<EventKind, number>;
  /** Use TeamSnap's "arrive N minutes early" when the event has it. */
  useTeamTime: boolean;
  /** Minutes before the leave time to send the reminder (0 = at leave time). */
  remindBefore: number;
  defaultDrive: number;
  home?: { lat: number; lng: number };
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

export function distanceKm(a: LatLng, b: LatLng): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Drive minutes from straight-line distance: roads ~1.35× longer, ~50 km/h, +5 min parking; to the next 5. */
export function estimateDrive(km: number): number {
  return Math.max(5, Math.ceil(((km * 1.35) / 50) * 60 / 5) * 5 + 5);
}

export function arriveEarly(e: Pick<SportEvent, 'kind' | 'arriveMinutesEarly'>, p: LeavePrefs): { minutes: number; fromTeam: boolean } {
  // TeamSnap sends 0 when the team hasn't set an arrival time, so only a positive time counts.
  if (p.useTeamTime && typeof e.arriveMinutesEarly === 'number' && e.arriveMinutesEarly > 0) return { minutes: e.arriveMinutesEarly, fromTeam: true };
  return { minutes: p.early[e.kind] ?? 0, fromTeam: false };
}

export type DriveSource = 'set' | 'estimate' | 'default';

export function driveFor(rinkKey: string | undefined, p: LeavePrefs, set: Record<string, number>, coords: Record<string, LatLng | null>):
  { minutes: number; source: DriveSource } {
  if (rinkKey && typeof set[rinkKey] === 'number') return { minutes: set[rinkKey], source: 'set' };
  const c = rinkKey ? coords[rinkKey] : undefined;
  if (p.home && c) return { minutes: estimateDrive(distanceKm(p.home, c)), source: 'estimate' };
  return { minutes: p.defaultDrive, source: 'default' };
}

export interface LeavePlan { leaveAt: Date; arriveAt: Date; early: number; fromTeam: boolean; drive: number; driveSource: DriveSource }

export function leavePlan(e: SportEvent, p: LeavePrefs, drive: { minutes: number; source: DriveSource }): LeavePlan {
  const start = new Date(e.start).getTime();
  const { minutes: early, fromTeam } = arriveEarly(e, p);
  const arriveAt = new Date(start - early * 60000);
  return { arriveAt, leaveAt: new Date(arriveAt.getTime() - drive.minutes * 60000), early, fromTeam, drive: drive.minutes, driveSource: drive.source };
}

/** Events that get a reminder: timed, not declined, starting within the horizon, reminder still ahead. */
export function remindable(events: SportEvent[], now: Date, days = 7): SportEvent[] {
  const end = now.getTime() + days * 86400000;
  return events.filter((e) => !e.allDay && e.rsvp !== 'no' && new Date(e.start).getTime() > now.getTime() && new Date(e.start).getTime() <= end);
}
