import type { SportEvent } from '../domain/types';
import { findConflicts } from './conflicts';

/** Remind about a missing RSVP once, when the event is this close. */
export const RSVP_REMIND_DAYS = 5;
/** The weekly summary goes out on Sunday from this hour (local time). */
export const SUMMARY_HOUR = 17;

const DAY = 86_400_000;

/**
 * Events that still need an RSVP and haven't been reminded about: RSVP-able (TeamSnap), not
 * answered, starting between now and [RSVP_REMIND_DAYS] ahead.
 */
export function rsvpDue(events: SportEvent[], reminded: Set<string>, now = new Date(), days = RSVP_REMIND_DAYS): SportEvent[] {
  const until = now.getTime() + days * DAY;
  return events
    .filter((e) => e.canRsvp && (!e.rsvp || e.rsvp === 'none') && !reminded.has(e.id))
    .filter((e) => { const t = new Date(e.start).getTime(); return t > now.getTime() && t <= until; })
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Monday 00:00 (local) of the week after [now]'s week — the week a Sunday summary is about. */
export function nextWeekStart(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const toMonday = ((8 - d.getDay()) % 7) || 7; // Sunday → 1 day, Monday → 7 days
  d.setDate(d.getDate() + toMonday);
  return d;
}

/** A key for the week a summary covers, so it's sent once ("2026-11-30"). */
export const weekKey = (monday: Date) =>
  `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;

/** True on Sunday from [SUMMARY_HOUR] until midnight, unless this week's summary already went out. */
export function summaryDue(now: Date, lastSentKey: string | undefined): boolean {
  if (now.getDay() !== 0 || now.getHours() < SUMMARY_HOUR) return false;
  return weekKey(nextWeekStart(now)) !== lastSentKey;
}

const short = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * The Sunday summary of next week, Monday to Sunday: one line per kid (events not tied to a kid get
 * the team name), plus overlaps and RSVPs still open.
 */
export function weekSummary(
  events: SportEvent[],
  whoFor: (e: SportEvent) => string,
  monday: Date,
): { title: string; body: string; count: number } {
  const end = monday.getTime() + 7 * DAY;
  const week = events
    .filter((e) => { const t = new Date(e.start).getTime(); return t >= monday.getTime() && t < end; })
    .sort((a, b) => a.start.localeCompare(b.start));
  const label = monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (!week.length) return { title: `Week of ${label}: nothing scheduled`, body: 'No games or practices on the schedule yet.', count: 0 };

  const byWho = new Map<string, SportEvent[]>();
  for (const e of week) { const w = whoFor(e); byWho.set(w, [...(byWho.get(w) ?? []), e]); }
  const lines = [...byWho].map(([who, list]) => {
    const n = (kind: SportEvent['kind']) => list.filter((e) => e.kind === kind).length;
    const plural = (k: number, word: string) => (k ? `${k} ${word}${k > 1 ? 's' : ''}` : '');
    const kinds = [plural(n('game'), 'game'), plural(n('practice'), 'practice'), plural(n('event'), 'event')].filter(Boolean).join(', ');
    return `${who}: ${kinds} · first ${short(list[0].start)}`;
  });
  const overlaps = findConflicts(week).pairs.length;
  const open = week.filter((e) => e.canRsvp && (!e.rsvp || e.rsvp === 'none')).length;
  if (overlaps) lines.push(`${overlaps} overlap${overlaps > 1 ? 's' : ''} to sort out`);
  if (open) lines.push(`${open} RSVP${open > 1 ? 's' : ''} still open`);
  return { title: `Week of ${label}: ${week.length} event${week.length > 1 ? 's' : ''}`, body: lines.join('\n'), count: week.length };
}
