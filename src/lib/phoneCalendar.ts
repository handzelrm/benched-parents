import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar/legacy';
import { Platform } from 'react-native';
import type { Kid, SportEvent } from '../domain/types';
import { C } from '../theme';
import { NO_KID, planCalendar, type CalEntry, type Written } from './calendarPlan';

const KEY = 'sideline:phoneCalendar';

interface State {
  on: boolean;
  /** Phone calendar id by kid id (or NO_KID). */
  calendars: Record<string, string>;
  written: Written;
}

const EMPTY: State = { on: false, calendars: {}, written: {} };

async function load(): Promise<State> {
  try { return { ...EMPTY, ...JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') }; } catch { return EMPTY; }
}
const save = (s: State) => AsyncStorage.setItem(KEY, JSON.stringify(s));

export async function phoneCalendarOn(): Promise<boolean> {
  return Platform.OS !== 'web' && (await load()).on;
}

/** Asks for calendar access; true if Benched Parents may write to the calendar. */
export async function turnOnPhoneCalendar(): Promise<boolean> {
  const perm = await Calendar.requestCalendarPermissionsAsync();
  if (!perm.granted) return false;
  await save({ ...(await load()), on: true });
  return true;
}

/** Turns it off and deletes Benched Parents' calendars (and so every event Benched Parents added). */
export async function turnOffPhoneCalendar(): Promise<void> {
  const s = await load();
  for (const id of Object.values(s.calendars)) await Calendar.deleteCalendarAsync(id).catch(() => {});
  await save(EMPTY);
}

async function sourceFor(): Promise<Partial<Calendar.Calendar>> {
  if (Platform.OS === 'ios') {
    const def = await Calendar.getDefaultCalendarAsync();
    return { sourceId: def.source.id };
  }
  return {
    source: { isLocalAccount: true, name: 'Benched Parents', type: Calendar.SourceType?.LOCAL ?? 'LOCAL' } as Calendar.Source,
    name: 'sideline', ownerAccount: 'Benched Parents', accessLevel: Calendar.CalendarAccessLevel.OWNER,
  };
}

/** The phone calendar for a kid, made if it's missing (or was deleted in the calendar app). */
async function calendarFor(s: State, cal: string, kids: Kid[]): Promise<string> {
  const kid = kids.find((k) => k.id === cal);
  const title = kid ? `Benched Parents · ${kid.name}` : 'Benched Parents';
  const color = kid?.color ?? C.accent;
  const existing = s.calendars[cal];
  if (existing) {
    const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const found = all.find((c) => c.id === existing);
    if (found) {
      if (found.title !== title || (found.color ?? '').toLowerCase() !== color.toLowerCase()) {
        await Calendar.updateCalendarAsync(existing, { title, color }).catch(() => {});
      }
      return existing;
    }
    // Deleted in the calendar app: forget what was in it.
    const prefix = JSON.stringify([cal]).slice(0, -1) + ',';
    for (const [ev, w] of Object.entries(s.written)) if (w.fp.startsWith(prefix)) delete s.written[ev];
  }
  const id = await Calendar.createCalendarAsync({ title, color, entityType: Calendar.EntityTypes.EVENT, ...(await sourceFor()) });
  s.calendars[cal] = id;
  return id;
}

const details = (e: CalEntry) => ({
  title: e.title, startDate: new Date(e.startDate), endDate: new Date(e.endDate), allDay: e.allDay,
  location: e.location ?? '', notes: e.notes ?? '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});

let running = false;

/** Makes the phone calendar match these events. Does nothing when it's off. */
export async function syncPhoneCalendar(
  events: SportEvent[], kids: Kid[], kidsFor: (e: SportEvent) => Kid[], teamName: (e: SportEvent) => string | undefined,
): Promise<void> {
  if (Platform.OS === 'web' || running) return;
  running = true;
  try {
    const s = await load();
    if (!s.on) return;
    if (!(await Calendar.getCalendarPermissionsAsync()).granted) return;
    const plan = planCalendar(events, kidsFor, teamName, s.written);
    const cal = async (k: string) => calendarFor(s, k, kids);
    for (const r of plan.remove) {
      await Calendar.deleteEventAsync(r.phoneId).catch(() => {});
      delete s.written[r.eventId];
    }
    for (const u of plan.update) {
      try {
        const want = await cal(u.entry.cal);
        const current = await Calendar.getEventAsync(u.phoneId).catch(() => undefined);
        if (current && current.calendarId === want) {
          await Calendar.updateEventAsync(u.phoneId, details(u.entry));
          s.written[u.eventId] = { id: u.phoneId, fp: u.fp };
        } else {
          // Moved to another kid's calendar, or deleted on the phone: add it again.
          if (current) await Calendar.deleteEventAsync(u.phoneId).catch(() => {});
          s.written[u.eventId] = { id: await Calendar.createEventAsync(want, details(u.entry)), fp: u.fp };
        }
      } catch { /* try again next sync */ }
    }
    for (const c of plan.create) {
      try {
        s.written[c.eventId] = { id: await Calendar.createEventAsync(await cal(c.entry.cal), details(c.entry)), fp: c.fp };
      } catch { /* try again next sync */ }
    }
    // Calendars for kids no longer on any event stay; one with no kid left is removed.
    for (const [k, id] of Object.entries(s.calendars)) {
      if (k !== NO_KID && !kids.some((x) => x.id === k)) { await Calendar.deleteCalendarAsync(id).catch(() => {}); delete s.calendars[k]; }
    }
    await save(s);
  } finally {
    running = false;
  }
}
