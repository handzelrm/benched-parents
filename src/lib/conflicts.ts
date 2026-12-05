import type { SportEvent } from '../domain/types';

const endMs = (e: SportEvent) => (e.end ? new Date(e.end).getTime() : new Date(e.start).getTime() + 60 * 60000);

/** Events on different teams that overlap in time — the "two places at once" problem for parents. */
export function findConflicts(events: SportEvent[]): { pairs: [SportEvent, SportEvent][]; ids: Set<string> } {
  const sorted = events.filter((e) => !e.allDay).sort((a, b) => a.start.localeCompare(b.start));
  const pairs: [SportEvent, SportEvent][] = [];
  for (let i = 0; i < sorted.length; i++) {
    const iEnd = endMs(sorted[i]);
    for (let j = i + 1; j < sorted.length; j++) {
      if (new Date(sorted[j].start).getTime() >= iEnd) break;
      if (sorted[i].teamId !== sorted[j].teamId) pairs.push([sorted[i], sorted[j]]);
    }
  }
  return { pairs, ids: new Set(pairs.flat().map((e) => e.id)) };
}
