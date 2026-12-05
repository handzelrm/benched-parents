import type { Account, Kid, SportEvent, Team } from '../domain/types';
import type { TeamStats } from './statsImport';
import type { StatsLink } from './statsLinks';

/**
 * What co-parents share (Supabase families.data). Each phone has its own team connections, so a
 * team's local id ("<account>:<remote id>") differs between phones; shared settings are keyed by
 * the team's id in its source instead ("teamsnap:123", or the calendar feed address).
 */
export interface SharedFamily {
  v: 1;
  kids: Kid[];
  /** Kid ids per shared team key. */
  teamKids: Record<string, string[]>;
  statsLinks: Record<string, StatsLink[]>;
  teamStats: Record<string, TeamStats>;
  /** Shared team keys hidden from the schedule. */
  hidden: string[];
}

export interface LocalFamily {
  kids: Kid[];
  teamKids: Record<string, string[]>;
  statsLinks: Record<string, StatsLink[]>;
  teamStats: Record<string, TeamStats>;
  hiddenTeams: string[];
}

export const EMPTY_SHARED: SharedFamily = { v: 1, kids: [], teamKids: {}, statsLinks: {}, teamStats: {}, hidden: [] };

/** The same team on every phone, or undefined for demo teams (never shared). */
export function teamShareKey(team: Team, accounts: Account[]): string | undefined {
  if (team.provider === 'demo') return undefined;
  if (team.provider === 'ics') {
    const url = accounts.find((a) => a.id === team.accountId)?.config.feedUrl;
    return url ? `ics:${url.trim().replace(/^webcal:/i, 'https:').toLowerCase()}` : undefined;
  }
  return `${team.provider}:${team.remoteId}`;
}

/** The same event on every phone (for carpool). */
export const eventShareKey = (e: SportEvent) => (e.provider === 'demo' ? undefined : `${e.provider}:${e.remoteId}`.slice(0, 200));

/** Reads a stored document, tolerating missing or older fields. */
export function readShared(data: unknown): SharedFamily {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<SharedFamily>;
  return {
    v: 1,
    kids: Array.isArray(d.kids) ? d.kids.filter((k) => k && typeof k.id === 'string' && typeof k.name === 'string') : [],
    teamKids: d.teamKids && typeof d.teamKids === 'object' ? d.teamKids : {},
    statsLinks: d.statsLinks && typeof d.statsLinks === 'object' ? d.statsLinks : {},
    teamStats: d.teamStats && typeof d.teamStats === 'object' ? d.teamStats : {},
    hidden: Array.isArray(d.hidden) ? d.hidden.filter((h) => typeof h === 'string') : [],
  };
}

function setOrDelete<T>(o: Record<string, T>, k: string, v: T | undefined) {
  if (v === undefined) delete o[k]; else o[k] = v;
}

/**
 * This phone's settings written over [base] (the family's last known document), so teams only
 * the other parent's phone has are kept.
 */
export function toShared(local: LocalFamily, teams: Team[], accounts: Account[], base: SharedFamily = EMPTY_SHARED): SharedFamily {
  const out: SharedFamily = {
    v: 1, kids: local.kids,
    teamKids: { ...base.teamKids }, statsLinks: { ...base.statsLinks }, teamStats: { ...base.teamStats }, hidden: [...base.hidden],
  };
  const hidden = new Set(out.hidden);
  for (const t of teams) {
    const key = teamShareKey(t, accounts);
    if (!key) continue;
    setOrDelete(out.teamKids, key, local.teamKids[t.id]);
    setOrDelete(out.statsLinks, key, local.statsLinks[t.id]);
    setOrDelete(out.teamStats, key, local.teamStats[t.id]);
    if (local.hiddenTeams.includes(t.id)) hidden.add(key); else hidden.delete(key);
  }
  const kidIds = new Set(local.kids.map((k) => k.id));
  for (const [k, ids] of Object.entries(out.teamKids)) out.teamKids[k] = ids.filter((id) => kidIds.has(id));
  out.hidden = [...hidden].sort();
  return out;
}

/** The family's document applied to this phone's teams. Teams the family hasn't seen keep their local settings. */
export function applyShared(local: LocalFamily, teams: Team[], accounts: Account[], remote: SharedFamily): LocalFamily {
  const out: LocalFamily = {
    kids: remote.kids,
    teamKids: { ...local.teamKids }, statsLinks: { ...local.statsLinks }, teamStats: { ...local.teamStats },
    hiddenTeams: [...local.hiddenTeams],
  };
  const hidden = new Set(out.hiddenTeams);
  for (const t of teams) {
    const key = teamShareKey(t, accounts);
    if (!key) continue;
    if (key in remote.teamKids) out.teamKids[t.id] = remote.teamKids[key];
    if (key in remote.statsLinks) out.statsLinks[t.id] = remote.statsLinks[key];
    if (key in remote.teamStats) out.teamStats[t.id] = remote.teamStats[key];
    if (remote.hidden.includes(key)) hidden.add(t.id);
    else if (key in remote.teamKids) hidden.delete(t.id);
  }
  const kidIds = new Set(remote.kids.map((k) => k.id));
  for (const [t, ids] of Object.entries(out.teamKids)) out.teamKids[t] = ids.filter((id) => kidIds.has(id));
  out.hiddenTeams = [...hidden];
  return out;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Joining a family: its kids stay, this phone's kids with the same name are treated as the same
 * kid, other kids are added, and this phone fills in teams the family has no settings for yet.
 */
export function mergeForJoin(remote: SharedFamily, mine: SharedFamily): SharedFamily {
  const kids = [...remote.kids];
  const idMap = new Map<string, string>();
  for (const k of mine.kids) {
    const match = kids.find((r) => sameName(r.name, k.name));
    if (match) idMap.set(k.id, match.id);
    else { kids.push(k); idMap.set(k.id, k.id); }
  }
  const mapIds = (ids: string[]) => [...new Set(ids.map((id) => idMap.get(id) ?? id))];
  const teamKids = { ...remote.teamKids };
  for (const [key, ids] of Object.entries(mine.teamKids)) if (!(key in teamKids)) teamKids[key] = mapIds(ids);
  return {
    v: 1, kids, teamKids,
    statsLinks: { ...mine.statsLinks, ...remote.statsLinks },
    teamStats: { ...mine.teamStats, ...remote.teamStats },
    hidden: [...new Set([...remote.hidden, ...mine.hidden.filter((h) => !(h in remote.teamKids))])],
  };
}

/** Stable JSON for change checks (key order doesn't matter). */
export function sharedFingerprint(s: SharedFamily): string {
  const sort = (v: unknown): unknown => (Array.isArray(v) ? v.map(sort)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v);
  return JSON.stringify(sort(s));
}
