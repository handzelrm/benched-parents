import type { RosterMember } from '../domain/types';

/**
 * Stats from a spreadsheet the parent exported from GameSheet (the Export button on the player or
 * goalie stats page), matched to the team's roster. Columns are found by their header names, so
 * other sites' CSV exports with the usual hockey headers work too.
 */

export interface SkaterLine { gp?: number; g?: number; a?: number; pts?: number; pim?: number }
export interface GoalieLine { gp?: number; w?: number; l?: number; ga?: number; sv?: number; svPct?: number; gaa?: number; so?: number }
export interface MemberStats { skater?: SkaterLine; goalie?: GoalieLine }

export interface TeamStats {
  /** Stats by roster member id. */
  members: Record<string, MemberStats>;
  /** The team in the file the roster matched ("Northtown Hawks"), if the file has a team column. */
  fileTeam?: string;
  importedAt: string;
}

export interface ImportResult {
  kind: 'skater' | 'goalie';
  matched: number;
  /** Roster players with no row in the file (goalies with goalie stats aren't counted for a skater file). */
  missing: string[];
  /** The file covers the whole league or division (it has a team column), not just this team. */
  leagueFile: boolean;
  fileTeam?: string;
  stats: TeamStats;
}

/** Rows of a CSV (or semicolon / tab separated) file, with quoted fields. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const first = clean.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => first.split(c).length;
  const sep = [',', ';', '\t'].reduce((best, c) => (count(c) > count(best) ? c : best), ',');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

const ALIASES: Record<string, string[]> = {
  name: ['name', 'player', 'playername', 'skater', 'goalie', 'goaltender', 'fullname'],
  first: ['first', 'firstname', 'givenname'],
  last: ['last', 'lastname', 'surname', 'familyname'],
  jersey: ['#', 'no', 'num', 'number', 'jersey', 'jerseynumber', 'sweater'],
  team: ['team', 'teamname', 'club'],
  gp: ['gp', 'games', 'gamesplayed'],
  g: ['g', 'goals'],
  a: ['a', 'assists', 'ast'],
  pts: ['pts', 'points', 'p', 'tp'],
  pim: ['pim', 'penaltyminutes', 'penaltymins'],
  w: ['w', 'wins'],
  l: ['l', 'losses'],
  ga: ['ga', 'goalsagainst'],
  sv: ['sv', 'saves'],
  svPct: ['sv%', 'svpct', 'savepct', 'save%', 'savepercentage', 'svp'],
  gaa: ['gaa', 'goalsagainstaverage'],
  so: ['so', 'shutouts'],
};

const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9#%]/g, '');

function columns(header: string[]): Partial<Record<keyof typeof ALIASES, number>> {
  const out: Partial<Record<string, number>> = {};
  header.forEach((h, i) => {
    const k = headerKey(h);
    for (const [field, names] of Object.entries(ALIASES)) if (out[field] === undefined && names.includes(k)) out[field] = i;
  });
  return out;
}

const num = (v: string | undefined) => {
  if (v === undefined || v === '' || v === '-') return undefined;
  const n = Number(v.replace(/%$/, '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

/** "Rivera, Avery" → "avery rivera"; drops accents, punctuation and a trailing "(C)". */
export function normName(n: string): string {
  const t = n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, '');
  const flipped = t.includes(',') ? t.split(',').map((s) => s.trim()).reverse().join(' ') : t;
  return flipped.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const lastName = (n: string) => n.split(' ').pop() ?? '';
const normJersey = (j: string | undefined) => (j ?? '').replace(/^#/, '').replace(/^0+(?=\d)/, '').trim();

interface Row { name: string; jersey: string; team: string; cells: string[] }

/**
 * Matches the file's rows to the roster and adds their stats to [previous]. A file with a team
 * column is narrowed to the team most of the roster is found in, so a division-wide export works.
 * A player matches by full name, then last name and jersey, then (within that team) jersey alone.
 */
export function importStats(text: string, roster: RosterMember[], previous?: TeamStats, now = new Date()): ImportResult {
  const rows = parseCsv(text);
  const headerAt = rows.findIndex((r) => { const c = columns(r); return (c.name !== undefined || c.last !== undefined) && (c.gp !== undefined || c.pts !== undefined || c.gaa !== undefined || c.ga !== undefined); });
  if (headerAt < 0) throw new Error("That file doesn't look like a stats export: it needs a player name column and stats columns like GP, PTS or GAA.");
  const col = columns(rows[headerAt]);
  const kind: ImportResult['kind'] = col.gaa !== undefined || col.svPct !== undefined || col.ga !== undefined ? 'goalie' : 'skater';
  const cell = (r: string[], k: keyof typeof ALIASES) => (col[k] === undefined ? undefined : r[col[k]!]);

  let data: Row[] = rows.slice(headerAt + 1).map((cells) => ({
    name: normName(cell(cells, 'name') ?? `${cell(cells, 'first') ?? ''} ${cell(cells, 'last') ?? ''}`),
    jersey: normJersey(cell(cells, 'jersey')),
    team: cell(cells, 'team') ?? '',
    cells,
  })).filter((r) => r.name && !/^(total|totals|team)$/.test(r.name));

  const players = roster.filter((m) => m.role === 'player');
  const rosterNames = new Set(players.map((m) => normName(m.name)));
  let fileTeam: string | undefined;
  if (col.team !== undefined) {
    const hits = new Map<string, number>();
    for (const r of data) if (rosterNames.has(r.name)) hits.set(r.team, (hits.get(r.team) ?? 0) + 1);
    fileTeam = [...hits].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (fileTeam !== undefined) data = data.filter((r) => r.team === fileTeam);
  }
  const jerseyAlone = col.team === undefined ? false : fileTeam !== undefined;

  const members: Record<string, MemberStats> = { ...(previous?.members ?? {}) };
  const missing: string[] = [];
  let matched = 0;
  for (const m of players) {
    const name = normName(m.name), jersey = normJersey(m.jersey);
    const row = data.find((r) => r.name === name)
      ?? (jersey ? data.find((r) => r.jersey === jersey && lastName(r.name) === lastName(name)) : undefined)
      ?? (jersey && jerseyAlone ? data.find((r) => r.jersey === jersey) : undefined);
    const current = { ...(members[m.id] ?? {}) };
    if (!row) {
      delete current[kind]; // a new file replaces this kind of stats; nothing left from an old import
      if (current.skater || current.goalie) members[m.id] = current; else delete members[m.id];
      if (kind === 'skater' && !current.goalie) missing.push(m.name);
      continue;
    }
    matched++;
    const n = (k: keyof typeof ALIASES) => num(cell(row.cells, k));
    if (kind === 'skater') {
      const g = n('g'), a = n('a');
      current.skater = { gp: n('gp'), g, a, pts: n('pts') ?? (g !== undefined && a !== undefined ? g + a : undefined), pim: n('pim') };
    } else {
      let svPct = n('svPct');
      if (svPct !== undefined && svPct > 1) svPct /= 100; // "91.2" → .912
      current.goalie = { gp: n('gp'), w: n('w'), l: n('l'), ga: n('ga'), sv: n('sv'), svPct, gaa: n('gaa'), so: n('so') };
    }
    members[m.id] = current;
  }
  if (!matched) {
    throw new Error(`None of this roster's players are in that file${data.length ? '' : ' (it has no player rows)'}. Check it's the export for this team's division.`);
  }
  return {
    kind, matched, missing, fileTeam, leagueFile: col.team !== undefined,
    stats: { members, fileTeam: fileTeam ?? previous?.fileTeam, importedAt: now.toISOString() },
  };
}

const fmt = (v: number | undefined, digits = 0) => (v === undefined ? undefined : v.toFixed(digits));

/** Why players weren't in the file, for the import message. */
export function missingNote(r: ImportResult): string | undefined {
  if (!r.missing.length) return undefined;
  const names = r.missing.slice(0, 4).join(', ') + (r.missing.length > 4 ? ` and ${r.missing.length - 4} more` : '');
  return r.leagueFile
    ? `No stats for ${names}: the league export lists only players with points. Pick your team for complete stats.`
    : `No stats yet for ${names} — not in a GameSheet game this season yet.`;
}

/** "6 GP · 3 G · 2 A · 5 PTS · 2 PIM" or "3 GP · .912 SV% · 2.10 GAA". */
export function statLine(s: MemberStats | undefined): string | undefined {
  if (!s) return undefined;
  const parts: string[] = [];
  const add = (v: string | undefined, label: string) => { if (v !== undefined) parts.push(`${v} ${label}`); };
  if (s.skater) {
    add(fmt(s.skater.gp), 'GP'); add(fmt(s.skater.g), 'G'); add(fmt(s.skater.a), 'A'); add(fmt(s.skater.pts), 'PTS'); add(fmt(s.skater.pim), 'PIM');
  }
  if (s.goalie) {
    if (!s.skater) add(fmt(s.goalie.gp), 'GP');
    if (s.goalie.w !== undefined || s.goalie.l !== undefined) parts.push(`${s.goalie.w ?? 0}-${s.goalie.l ?? 0}`);
    add(s.goalie.svPct === undefined ? undefined : s.goalie.svPct.toFixed(3).replace(/^0/, ''), 'SV%');
    add(fmt(s.goalie.gaa, 2), 'GAA');
    if (s.goalie.so) add(fmt(s.goalie.so), 'SO');
  }
  return parts.length ? parts.join(' · ') : undefined;
}
