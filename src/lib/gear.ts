import type { EventKind, SportEvent } from '../domain/types';

/** Gear lists per kind of event, and what's been packed for each event (by its shared key). */
export type GearLists = Record<EventKind, string[]>;

export const DEFAULT_GEAR: GearLists = {
  game: ['Jersey', 'Socks', 'Skates (sharpened?)', 'Helmet & cage', 'Gloves', 'Stick', 'Pads & pants', 'Mouthguard', 'Water bottle'],
  practice: ['Practice jersey', 'Skates', 'Helmet & cage', 'Gloves', 'Stick', 'Pads & pants', 'Water bottle'],
  event: ['Sneakers', 'Water bottle'],
};

export function readLists(v: unknown): GearLists {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<EventKind, unknown>>;
  const list = (k: EventKind) => (Array.isArray(o[k]) ? (o[k] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 30) : DEFAULT_GEAR[k]);
  return { game: list('game'), practice: list('practice'), event: list('event') };
}

/** The list for an event: its kind's list, with the jersey marked home or away for games. */
export function itemsFor(e: Pick<SportEvent, 'kind' | 'homeAway'>, lists: GearLists): string[] {
  const items = lists[e.kind] ?? [];
  if (e.kind !== 'game' || !e.homeAway) return items;
  return items.map((x) => (x === 'Jersey' ? `Jersey (${e.homeAway})` : x));
}

export function packedCount(items: string[], checked: string[]): number {
  const set = new Set(checked);
  return items.filter((x) => set.has(x)).length;
}

export const cleanItem = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);
