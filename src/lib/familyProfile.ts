import type { RosterMember } from '../domain/types';
import { supabase } from './supabase';

/**
 * Family profiles (Supabase family_profiles / family_players, see 0006_family_profiles.sql): a
 * family's parents and kids, linked to their player on a team so other parents on that team
 * can see who belongs to whom. Editable by you and a co-parent in your shared family.
 */
export const PARENT_ROLES = ['Mom', 'Dad', 'Parent', 'Stepparent', 'Guardian', 'Grandparent', 'Other'] as const;

export interface FamilyParent { name: string; role?: string }
export interface FamilyKid { name: string; note?: string }
export interface PlayerLink { teamKey: string; playerKey: string; playerName: string; jersey?: string }

export interface FamilyProfile {
  id: string;
  owner: string;
  name: string;
  parents: FamilyParent[];
  kids: FamilyKid[];
  note?: string;
  updatedAt: string;
  players: PlayerLink[];
}

export interface ProfileDraft { name: string; parents: FamilyParent[]; kids: FamilyKid[]; note: string }

const tidy = (s: string | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Drops blank rows and trims names, ready to save. */
export function cleanDraft(d: ProfileDraft): ProfileDraft {
  return {
    name: tidy(d.name, 60),
    parents: d.parents.map((p) => ({ name: tidy(p.name, 40), ...(tidy(p.role, 20) ? { role: tidy(p.role, 20) } : {}) })).filter((p) => p.name).slice(0, 6),
    kids: d.kids.map((x) => ({ name: tidy(x.name, 40), ...(tidy(x.note, 60) ? { note: tidy(x.note, 60) } : {}) })).filter((x) => x.name).slice(0, 10),
    note: tidy(d.note, 200),
  };
}

export function profileProblem(d: ProfileDraft): string | undefined {
  const c = cleanDraft(d);
  if (!c.name) return 'Give your family a name, like "The Riveras".';
  if (!c.parents.length) return 'Add at least one parent.';
  if (d.parents.length > 6) return 'Up to 6 parents.';
  if (d.kids.length > 10) return 'Up to 10 kids.';
  return undefined;
}

/** Key for a player: their roster id when there is a roster, else their name. */
export const nameKey = (name: string) => `name:${name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
export const playerKeyOf = (m: Pick<RosterMember, 'id'>) => m.id;

/** Is this link for this roster player (by roster id, or by name for links typed by hand)? */
export const linkIsFor = (l: PlayerLink, m: Pick<RosterMember, 'id' | 'name'>) => l.playerKey === m.id || l.playerKey === nameKey(m.name);

/** "Rob (Dad), Jane (Mom)". */
export const parentsLine = (p: FamilyParent[]) => p.map((x) => (x.role ? `${x.name} (${x.role})` : x.name)).join(', ');
/** "Jonah (plays 10U), Rosie". */
export const kidsLine = (s: FamilyKid[]) => s.map((x) => (x.note ? `${x.name} (${x.note})` : x.name)).join(', ');

/** The player's brothers and sisters: the family's kids other than the player. */
export function siblingsFor(f: Pick<FamilyProfile, 'kids'>, playerName: string): FamilyKid[] {
  const words = new Set(playerName.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const first = (n: string) => n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] ?? '';
  return f.kids.filter((k) => !words.has(first(k.name)));
}

/** Players on the roster whose first name matches one of your kids, best guesses first. */
export function suggestPlayers(members: RosterMember[], kidNames: string[]): RosterMember[] {
  const names = new Set(kidNames.map((k) => k.trim().toLowerCase()));
  const first = (m: RosterMember) => (m.firstName ?? m.name.split(' ')[0]).trim().toLowerCase();
  const players = members.filter((m) => m.role === 'player');
  return [...players.filter((m) => names.has(first(m))), ...players.filter((m) => !names.has(first(m)))];
}

/** One team's families, by player: each roster player, or a hand-typed player, with their families. */
export function familiesByPlayer(profiles: FamilyProfile[], teamKey: string): { link: PlayerLink; families: FamilyProfile[] }[] {
  const out = new Map<string, { link: PlayerLink; families: FamilyProfile[] }>();
  for (const f of profiles) {
    for (const l of f.players) {
      if (l.teamKey !== teamKey) continue;
      const row = out.get(l.playerKey) ?? { link: l, families: [] };
      if (!row.families.some((x) => x.id === f.id)) row.families.push(f);
      out.set(l.playerKey, row);
    }
  }
  return [...out.values()].sort((a, b) => a.link.playerName.localeCompare(b.link.playerName));
}

// ---- server ----

interface Row {
  id: string; owner: string; name: string; parents: FamilyParent[] | null; kids: FamilyKid[] | null; note: string | null; updated_at: string;
  family_players: { team_key: string; player_key: string; player_name: string; jersey: string | null }[] | null;
}
const COLS = 'id, owner, name, parents, kids, note, updated_at, family_players(team_key, player_key, player_name, jersey)';
const need = () => { if (!supabase) throw new Error('Sign in to use family profiles.'); return supabase; };
const toProfile = (r: Row): FamilyProfile => ({
  id: r.id, owner: r.owner, name: r.name, parents: Array.isArray(r.parents) ? r.parents : [], kids: Array.isArray(r.kids) ? r.kids : [],
  note: r.note ?? undefined, updatedAt: r.updated_at,
  players: (r.family_players ?? []).map((p) => ({ teamKey: p.team_key, playerKey: p.player_key, playerName: p.player_name, jersey: p.jersey ?? undefined })),
});

/** Your family's profile: yours, or your co-parent's when they made it. */
export async function loadMyProfile(familyUserIds: string[]): Promise<FamilyProfile | undefined> {
  if (!familyUserIds.length) return undefined;
  const { data, error } = await need().from('family_profiles').select(COLS).in('owner', familyUserIds).order('updated_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0] ? toProfile(data[0] as unknown as Row) : undefined;
}

/** Creates your profile, or saves changes to the existing one. Returns its id. */
export async function saveProfile(draft: ProfileDraft, id?: string): Promise<string> {
  const problem = profileProblem(draft);
  if (problem) throw new Error(problem);
  const c = cleanDraft(draft);
  const row = { name: c.name, parents: c.parents, kids: c.kids, note: c.note || null };
  const q = id
    ? need().from('family_profiles').update(row).eq('id', id).select('id').single()
    : need().from('family_profiles').insert(row).select('id').single();
  const { data, error } = await q;
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function deleteProfile(id: string): Promise<void> {
  const { error } = await need().from('family_profiles').delete().eq('id', id);
  if (error) throw error;
}

export async function linkPlayer(profileId: string, l: PlayerLink): Promise<void> {
  const { error } = await need().from('family_players').upsert({
    profile_id: profileId, team_key: l.teamKey, player_key: l.playerKey.slice(0, 120), player_name: tidy(l.playerName, 80), jersey: tidy(l.jersey, 4) || null,
  }, { onConflict: 'profile_id,team_key,player_key' });
  if (error) throw error;
}

export async function unlinkPlayer(profileId: string, teamKey: string, playerKey: string): Promise<void> {
  const { error } = await need().from('family_players').delete().eq('profile_id', profileId).eq('team_key', teamKey).eq('player_key', playerKey);
  if (error) throw error;
}

/** Every family linked to a player on this team (that you can see: you have the team connected). */
export async function loadTeamFamilies(teamKey: string): Promise<FamilyProfile[]> {
  const { data: links, error } = await need().from('family_players').select('profile_id').eq('team_key', teamKey).limit(200);
  if (error) throw error;
  const ids = [...new Set((links ?? []).map((l: { profile_id: string }) => l.profile_id))];
  if (!ids.length) return [];
  const { data, error: e2 } = await need().from('family_profiles').select(COLS).in('id', ids);
  if (e2) throw e2;
  return (data as unknown as Row[]).map(toProfile);
}

export function profileError(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/(relation|table).*(family_profiles|family_players).*does not exist|could not find the table/i.test(m)) return 'The server needs its latest setup (0006_family_profiles.sql) for family profiles.';
  if (/row-level security/i.test(m)) return "You can only link players on teams you've connected in Benched Parents.";
  if (/duplicate key.*owner/i.test(m)) return 'You already have a family profile. Pull down to reload it.';
  if (/network request failed|fetch/i.test(m)) return 'No connection. Try again when you’re online.';
  return m;
}
