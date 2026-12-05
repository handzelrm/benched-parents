const DAY = 24 * 60 * 60 * 1000;

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function addMinutes(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60000);
}

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function dayLabel(iso: string, now = new Date()): string {
  const d = startOfDay(new Date(iso));
  const diff = Math.round((d.getTime() - startOfDay(now).getTime()) / DAY);
  const long = d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  if (diff === 0) return `Today · ${long}`;
  if (diff === 1) return `Tomorrow · ${long}`;
  if (diff === -1) return `Yesterday · ${long}`;
  return long;
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function timeRange(start: string, end?: string, allDay?: boolean): string {
  if (allDay) return 'All day';
  return end ? `${timeLabel(start)} – ${timeLabel(end)}` : timeLabel(start);
}

/** "2m", "3h", "Tue", "Nov 4" — compact chat timestamps. */
export function relativeShort(iso: string, now = new Date()): string {
  const t = new Date(iso);
  const mins = Math.round((now.getTime() - t.getTime()) / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (mins < 60 * 24 && t.getDate() === now.getDate()) return timeLabel(iso);
  if (mins < 60 * 24 * 6) return t.toLocaleDateString(undefined, { weekday: 'short' });
  return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function overlaps(aStart: string, aEnd: string | undefined, bStart: string, bEnd: string | undefined) {
  const as = new Date(aStart).getTime();
  const ae = aEnd ? new Date(aEnd).getTime() : as + 60 * 60000;
  const bs = new Date(bStart).getTime();
  const be = bEnd ? new Date(bEnd).getTime() : bs + 60 * 60000;
  return as < be && bs < ae;
}

export function uid(prefix = ''): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
