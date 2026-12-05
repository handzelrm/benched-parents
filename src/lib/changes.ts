import type { SportEvent } from '../domain/types';

/** What Benched Parents last saw of each upcoming event, by event id. */
export type Snapshot = Record<string, { start: string; end?: string; location?: string; title: string; teamId: string }>;

export type ChangeKind = 'new' | 'moved' | 'location' | 'cancelled';

export interface Change {
  kind: ChangeKind;
  eventId: string;
  teamId: string;
  title: string;
  /** Current start (for cancelled: the start it had). */
  start: string;
  location?: string;
  before?: { start?: string; location?: string };
}

export const HORIZON_DAYS = 21;

export function snapshotOf(events: SportEvent[], now = new Date()): Snapshot {
  const out: Snapshot = {};
  for (const e of events) {
    if (new Date(e.start) < now) continue;
    out[e.id] = { start: e.start, end: e.end, location: e.location?.trim() || undefined, title: e.title, teamId: e.teamId };
  }
  return out;
}

/**
 * Changes between what Benched Parents saw before and now, for events starting between [now] and
 * [HORIZON_DAYS] ahead. Times are compared as instants, so "…Z" vs "+00:00" isn't a change.
 */
export function diffSchedule(prev: Snapshot, next: Snapshot, now = new Date(), horizonDays = HORIZON_DAYS): Change[] {
  const end = now.getTime() + horizonDays * 86_400_000;
  const inWindow = (iso: string) => { const t = new Date(iso).getTime(); return t >= now.getTime() && t <= end; };
  const changes: Change[] = [];

  for (const [id, n] of Object.entries(next)) {
    const p = prev[id];
    if (!p) {
      if (inWindow(n.start)) changes.push({ kind: 'new', eventId: id, teamId: n.teamId, title: n.title, start: n.start, location: n.location });
      continue;
    }
    if (!inWindow(n.start) && !inWindow(p.start)) continue;
    if (new Date(p.start).getTime() !== new Date(n.start).getTime()) {
      changes.push({ kind: 'moved', eventId: id, teamId: n.teamId, title: n.title, start: n.start, location: n.location, before: { start: p.start } });
    } else if ((p.location ?? '') !== (n.location ?? '') && n.location) {
      changes.push({ kind: 'location', eventId: id, teamId: n.teamId, title: n.title, start: n.start, location: n.location, before: { location: p.location } });
    }
  }
  for (const [id, p] of Object.entries(prev)) {
    if (!next[id] && inWindow(p.start)) {
      changes.push({ kind: 'cancelled', eventId: id, teamId: p.teamId, title: p.title, start: p.start, location: p.location });
    }
  }
  return changes.sort((a, b) => a.start.localeCompare(b.start));
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

/** Notification text for one change. [who] is e.g. "Avery · NH10U-2". */
export function describeChange(c: Change, who: string): { title: string; body: string } {
  switch (c.kind) {
    case 'new':
      return { title: `${who}: new ${c.title.toLowerCase().includes('practice') ? 'practice' : 'event'}`, body: `${c.title} · ${when(c.start)}${c.location ? ` · ${c.location}` : ''}` };
    case 'moved': {
      const was = c.before?.start ? (sameDay(c.before.start, c.start) ? time(c.before.start) : when(c.before.start)) : '';
      return { title: `${who}: time changed`, body: `${c.title} is now ${when(c.start)}${was ? ` (was ${was})` : ''}` };
    }
    case 'location':
      return { title: `${who}: location changed`, body: `${c.title} · ${when(c.start)} · now at ${c.location}` };
    case 'cancelled':
      return { title: `${who}: cancelled`, body: `${c.title} · ${when(c.start)} is no longer on the schedule` };
  }
}
