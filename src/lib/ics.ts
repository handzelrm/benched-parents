/**
 * Minimal iCalendar (RFC 5545) VEVENT parser. Both GameChanger ("Sync to calendar")
 * and TeamSnap ("Export/Subscribe to calendar") publish per-team feeds in this format,
 * which makes it the most reliable way to pull schedules from either app.
 */

export interface IcsEvent {
  uid: string;
  summary: string;
  start: Date;
  end?: Date;
  allDay: boolean;
  location?: string;
  description?: string;
  status?: string;
}

function unfold(text: string): string[] {
  // Lines starting with a space/tab continue the previous line.
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function unescape(v: string): string {
  return v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

/**
 * Parses DATE / DATE-TIME values. UTC ("Z") is exact; floating and TZID times are
 * treated as device-local, which is right for the common case of a family and its
 * teams sharing one time zone.
 */
export function parseIcsDate(value: string, params: Record<string, string>): { date: Date; allDay: boolean } {
  const v = value.trim();
  if (params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    const y = +v.slice(0, 4), m = +v.slice(4, 6) - 1, d = +v.slice(6, 8);
    return { date: new Date(y, m, d), allDay: true };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return { date: new Date(v), allDay: false };
  const [, y, mo, d, h, mi, s = '00', z] = m;
  const date = z
    ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s))
    : new Date(+y, +mo - 1, +d, +h, +mi, +s);
  return { date, allDay: false };
}

export function parseIcs(text: string): IcsEvent[] {
  const out: IcsEvent[] = [];
  let cur: Partial<IcsEvent> | null = null;
  for (const raw of unfold(text)) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur?.start && cur.summary !== undefined) {
        out.push({ uid: cur.uid ?? `${cur.summary}-${cur.start.getTime()}`, allDay: !!cur.allDay, ...cur } as IcsEvent);
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [name, ...paramParts] = line.slice(0, colon).split(';');
    const params: Record<string, string> = {};
    for (const p of paramParts) {
      const [k, val] = p.split('=');
      if (k && val) params[k.toUpperCase()] = val.replace(/^"|"$/g, '');
    }
    const value = line.slice(colon + 1);
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value; break;
      case 'SUMMARY': cur.summary = unescape(value); break;
      case 'LOCATION': cur.location = unescape(value) || undefined; break;
      case 'DESCRIPTION': cur.description = unescape(value) || undefined; break;
      case 'STATUS': cur.status = value; break;
      case 'DTSTART': { const r = parseIcsDate(value, params); cur.start = r.date; cur.allDay = r.allDay; break; }
      case 'DTEND': cur.end = parseIcsDate(value, params).date; break;
    }
  }
  return out;
}

/** Guess game vs practice and pull out the opponent from typical titles ("vs Tigers", "@ Hawks"). */
export function classify(summary: string): { kind: 'game' | 'practice' | 'event'; opponent?: string; homeAway?: 'home' | 'away' } {
  const s = summary.trim();
  if (/practice|training|skills|clinic/i.test(s)) return { kind: 'practice' };
  const vs = s.match(/\b(?:vs\.?|versus)\s+(.+)$/i);
  if (vs) return { kind: 'game', opponent: vs[1].trim(), homeAway: 'home' };
  const at = s.match(/(?:^|\s)(?:@|at)\s+(.+)$/i);
  if (at && /game|@/i.test(s)) return { kind: 'game', opponent: at[1].trim(), homeAway: 'away' };
  if (/game|match|tournament|scrimmage|playoff/i.test(s)) return { kind: 'game' };
  return { kind: 'event' };
}

/** The feed's own name (X-WR-CALNAME), which GameChanger and TeamSnap set to the team name. */
export function parseCalendarName(text: string): string | undefined {
  const line = unfold(text).find((l) => /^X-WR-CALNAME[:;]/i.test(l));
  const v = line ? unescape(line.slice(line.indexOf(':') + 1)).trim() : '';
  return v || undefined;
}

export function normalizeFeedUrl(url: string): string {
  return url.trim().replace(/^webcals?:\/\//i, 'https://');
}
