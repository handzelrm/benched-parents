import type { Kid, SportEvent } from '../domain/types';

/**
 * What Benched Parents writes to the phone's calendar: one calendar per kid ("Benched Parents · Avery", in the
 * kid's colour; "Benched Parents" for teams with no kid), holding that kid's upcoming events. Pure
 * planning here; lib/phoneCalendar does the writing.
 */
export const CAL_HORIZON_DAYS = 90;
export const NO_KID = '_';

export interface CalEntry {
  /** Which Benched Parents calendar: a kid id or NO_KID. */
  cal: string;
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  location?: string;
  notes?: string;
}

/** What Benched Parents already wrote: phone event id and a fingerprint, by Benched Parents event id. */
export type Written = Record<string, { id: string; fp: string }>;

export interface CalPlan {
  create: { eventId: string; entry: CalEntry; fp: string }[];
  update: { eventId: string; phoneId: string; entry: CalEntry; fp: string }[];
  remove: { eventId: string; phoneId: string }[];
}

export function entryFor(e: SportEvent, kids: Kid[], teamName: string | undefined): CalEntry {
  const start = new Date(e.start);
  const end = e.end ? new Date(e.end) : new Date(start.getTime() + 60 * 60 * 1000);
  const who = kids.map((k) => k.name).join(' & ');
  const title = [who, teamName && !e.title.includes(teamName) ? `${teamName} ${e.title}` : e.title].filter(Boolean).join(': ');
  return {
    cal: kids[0]?.id ?? NO_KID,
    title,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    allDay: !!e.allDay,
    location: e.location?.trim() || undefined,
    notes: [e.notes?.trim(), 'Added by Benched Parents. Changes made here are replaced on the next sync.'].filter(Boolean).join('\n\n'),
  };
}

const fingerprint = (c: CalEntry) => JSON.stringify([c.cal, c.title, c.startDate, c.endDate, c.allDay, c.location ?? '', c.notes ?? '']);

/** Events to add, change and take off the phone calendar so it matches [events]. */
export function planCalendar(
  events: SportEvent[], kidsFor: (e: SportEvent) => Kid[], teamName: (e: SportEvent) => string | undefined,
  written: Written, now = new Date(),
): CalPlan {
  const from = now.getTime() - 24 * 3600 * 1000, to = now.getTime() + CAL_HORIZON_DAYS * 24 * 3600 * 1000;
  const plan: CalPlan = { create: [], update: [], remove: [] };
  const keep = new Set<string>();
  for (const e of events) {
    const t = new Date(e.start).getTime();
    if (t < from || t > to) continue;
    keep.add(e.id);
    const entry = entryFor(e, kidsFor(e), teamName(e));
    const fp = fingerprint(entry);
    const had = written[e.id];
    if (!had) plan.create.push({ eventId: e.id, entry, fp });
    else if (had.fp !== fp) plan.update.push({ eventId: e.id, phoneId: had.id, entry, fp });
  }
  for (const [eventId, w] of Object.entries(written)) if (!keep.has(eventId)) plan.remove.push({ eventId, phoneId: w.id });
  return plan;
}
