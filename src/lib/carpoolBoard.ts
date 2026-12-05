import { supabase } from './supabase';

/**
 * The carpool board (Supabase carpool_posts / carpool_replies, see 0005_carpool_board.sql):
 * parents on the same team ask for rides or offer seats, for an event or the team in general,
 * to the event, home from it, or both ways. Only Benched Parents users with that team connected see it.
 */
export type PostKind = 'need' | 'offer';
export type Direction = 'to' | 'from' | 'round';

export const DIRECTIONS: { key: Direction; label: string; short: string }[] = [
  { key: 'to', label: 'To the event', short: 'there' },
  { key: 'from', label: 'Home after', short: 'home' },
  { key: 'round', label: 'Round trip', short: 'both ways' },
];

export interface CarpoolReply {
  userId: string;
  username?: string;
  seats: number;
  direction: Direction;
  note?: string;
  createdAt: string;
}

export interface CarpoolPost {
  id: string;
  teamKey: string;
  eventKey?: string;
  eventTitle?: string;
  eventStart?: string;
  kind: PostKind;
  direction: Direction;
  seats: number;
  note?: string;
  closed: boolean;
  postedBy: string;
  username?: string;
  createdAt: string;
  replies: CarpoolReply[];
}

export interface CarpoolDraft {
  teamKey: string;
  eventKey?: string;
  eventTitle?: string;
  eventStart?: string;
  kind: PostKind;
  direction: Direction;
  seats: number;
  note: string;
}

export function draftProblem(d: CarpoolDraft): string | undefined {
  if (!d.teamKey) return 'Pick a team.';
  if (!Number.isInteger(d.seats) || d.seats < 1 || d.seats > 8) return 'Pick between 1 and 8.';
  if (d.note.trim().length > 300) return 'Keep the note under 300 characters.';
  return undefined;
}

const dirOf = (k: Direction) => DIRECTIONS.find((x) => x.key === k)!;
const kids = (n: number) => `${n} kid${n === 1 ? '' : 's'}`;

/** "Needs a ride for 2 kids · both ways" / "Has 3 seats · home". */
export function postHeadline(p: Pick<CarpoolPost, 'kind' | 'seats' | 'direction'>): string {
  return p.kind === 'need'
    ? `Needs a ride for ${kids(p.seats)} · ${dirOf(p.direction).short}`
    : `Has ${p.seats} seat${p.seats === 1 ? '' : 's'} · ${dirOf(p.direction).short}`;
}

/** "Can drive 2 · there" / "2 kids · both ways". */
export function replyLine(kind: PostKind, r: Pick<CarpoolReply, 'seats' | 'direction'>): string {
  return kind === 'need' ? `Can take ${kids(r.seats)} · ${dirOf(r.direction).short}` : `Wants seats for ${kids(r.seats)} · ${dirOf(r.direction).short}`;
}

/** The legs of a trip: a round trip is there and home. */
export const legs = (d: Direction): ('to' | 'from')[] => (d === 'round' ? ['to', 'from'] : [d]);

/** Do two trips share a leg (so one parent's offer can help with the other's request)? */
export const shareLeg = (a: Direction, b: Direction) => legs(a).some((l) => legs(b).includes(l));

/** How many of a post's seats/kids are still open, per leg. */
export function openSeats(p: CarpoolPost): { to: number; from: number } {
  const left = { to: p.direction === 'from' ? 0 : p.seats, from: p.direction === 'to' ? 0 : p.seats };
  for (const r of p.replies) {
    if (r.direction !== 'from') left.to -= r.seats;
    if (r.direction !== 'to') left.from -= r.seats;
  }
  return { to: Math.max(0, left.to), from: Math.max(0, left.from) };
}

/** Still open: not closed, with an uncovered leg. */
export function isOpen(p: CarpoolPost): boolean {
  if (p.closed) return false;
  const o = openSeats(p);
  return o.to > 0 || o.from > 0;
}

/** "Filled", "1 seat left there", "Still needs a ride home for 1 kid". */
export function statusLine(p: CarpoolPost): string {
  if (p.closed) return p.kind === 'need' ? 'Sorted' : 'No longer offered';
  const o = openSeats(p);
  if (!o.to && !o.from) return p.kind === 'need' ? 'Covered' : 'Full';
  const part = (n: number, leg: string) => (p.kind === 'need' ? `${kids(n)} ${leg}` : `${n} seat${n === 1 ? '' : 's'} ${leg}`);
  const legs = o.to && o.from && o.to === o.from ? [part(o.to, 'both ways')]
    : [o.to ? part(o.to, 'there') : '', o.from ? part(o.from, 'home') : ''].filter(Boolean);
  return p.kind === 'need' ? `Still needs: ${legs.join(', ')}` : `Open: ${legs.join(', ')}`;
}

/**
 * For a request, the open offers on the same team for the same event (or general ones) that share
 * a leg of its trip; for an offer, the open requests it could help with.
 */
export function matchesFor(post: CarpoolPost, all: CarpoolPost[]): CarpoolPost[] {
  return all.filter((o) => {
    if (o.id === post.id || o.kind === post.kind || o.teamKey !== post.teamKey || !isOpen(o) || o.postedBy === post.postedBy) return false;
    if (post.eventKey && o.eventKey && o.eventKey !== post.eventKey) return false;
    return shareLeg(o.direction, post.direction);
  });
}

/** Upcoming first (by event time, general posts by when posted), closed ones last. */
export function sortPosts(posts: CarpoolPost[]): CarpoolPost[] {
  const when = (p: CarpoolPost) => p.eventStart ?? p.createdAt;
  return [...posts].sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || when(a).localeCompare(when(b)));
}

// ---- server ----

interface Row {
  id: string; team_key: string; event_key: string | null; event_title: string | null; event_start: string | null;
  kind: PostKind; direction: Direction; seats: number; note: string | null; closed: boolean; posted_by: string; created_at: string;
  profiles: { username: string } | { username: string }[] | null;
  carpool_replies: { user_id: string; seats: number; direction: Direction; note: string | null; created_at: string;
    profiles: { username: string } | { username: string }[] | null }[] | null;
}
const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v ?? undefined);
const need = () => { if (!supabase) throw new Error('Sign in to use the carpool board.'); return supabase; };

/** Tells the server which teams this parent has, so their boards are visible. */
export async function linkTeams(teams: { key: string; name: string }[]): Promise<void> {
  if (!supabase || !teams.length) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from('team_links')
    .upsert(teams.map((t) => ({ team_key: t.key, team_name: t.name.slice(0, 120), updated_at: now })), { onConflict: 'user_id,team_key' });
  if (error) throw error;
}

/** Board posts for these teams: upcoming events and general posts from the last 30 days. */
export async function loadBoard(teamKeys: string[], now = new Date()): Promise<CarpoolPost[]> {
  if (!teamKeys.length) return [];
  const since = new Date(now.getTime() - 12 * 3600 * 1000).toISOString();
  const generalSince = new Date(now.getTime() - 30 * 86400 * 1000).toISOString();
  const { data, error } = await need().from('carpool_posts')
    .select('id, team_key, event_key, event_title, event_start, kind, direction, seats, note, closed, posted_by, created_at, profiles!carpool_posts_posted_by_fkey(username), carpool_replies(user_id, seats, direction, note, created_at, profiles(username))')
    .in('team_key', teamKeys)
    .or(`event_start.gte.${since},and(event_start.is.null,created_at.gte.${generalSince})`)
    .limit(200);
  if (error) throw error;
  return sortPosts((data as unknown as Row[]).map((r) => ({
    id: r.id, teamKey: r.team_key, eventKey: r.event_key ?? undefined, eventTitle: r.event_title ?? undefined,
    eventStart: r.event_start ?? undefined, kind: r.kind, direction: r.direction, seats: r.seats, note: r.note ?? undefined,
    closed: r.closed, postedBy: r.posted_by, username: one(r.profiles)?.username, createdAt: r.created_at,
    replies: (r.carpool_replies ?? []).map((x) => ({
      userId: x.user_id, username: one(x.profiles)?.username, seats: x.seats, direction: x.direction, note: x.note ?? undefined, createdAt: x.created_at,
    })).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  })));
}

export async function createPost(d: CarpoolDraft): Promise<void> {
  const problem = draftProblem(d);
  if (problem) throw new Error(problem);
  const { error } = await need().from('carpool_posts').insert({
    team_key: d.teamKey, event_key: d.eventKey ?? null, event_title: d.eventTitle?.slice(0, 160) ?? null, event_start: d.eventStart ?? null,
    kind: d.kind, direction: d.direction, seats: d.seats, note: d.note.trim() || null,
  });
  if (error) throw error;
}

export async function setPostClosed(id: string, closed: boolean): Promise<void> {
  const { error } = await need().from('carpool_posts').update({ closed }).eq('id', id);
  if (error) throw error;
}

export async function deletePost(id: string): Promise<void> {
  const { error } = await need().from('carpool_posts').delete().eq('id', id);
  if (error) throw error;
}

export async function reply(postId: string, seats: number, direction: Direction, note: string): Promise<void> {
  const { error } = await need().from('carpool_replies')
    .upsert({ post_id: postId, seats, direction, note: note.trim() || null }, { onConflict: 'post_id,user_id' });
  if (error) throw error;
}

/** Takes back your reply, or (on your own post) removes someone's. */
export async function removeReply(postId: string, userId: string): Promise<void> {
  const { error } = await need().from('carpool_replies').delete().eq('post_id', postId).eq('user_id', userId);
  if (error) throw error;
}

export function boardError(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/(relation|table).*(carpool_posts|team_links|carpool_replies).*does not exist|could not find the table/i.test(m)) return 'The server needs its latest setup (0005_carpool_board.sql) for the carpool board.';
  if (/row-level security/i.test(m)) return "You can only post for teams you've connected in Benched Parents.";
  if (/network request failed|fetch/i.test(m)) return 'No connection. Try again when you’re online.';
  return m;
}

// ---- phone numbers shared with one parent ----

export interface CarpoolContact { postId: string; fromUser: string; toUser: string; phone: string }

/** A phone number someone could type: 7–15 digits, with +, spaces, dashes, dots or brackets. */
export function phoneProblem(phone: string): string | undefined {
  const t = phone.trim();
  if (!/^[0-9+() .-]+$/.test(t)) return 'Use digits, spaces and dashes only.';
  const digits = t.replace(/\D/g, '').length;
  if (digits < 7 || digits > 15 || t.length > 25) return "That doesn't look like a phone number.";
  return undefined;
}

export async function loadContacts(postIds: string[]): Promise<CarpoolContact[]> {
  if (!postIds.length || !supabase) return [];
  const { data, error } = await supabase.from('carpool_contacts').select('post_id, from_user, to_user, phone').in('post_id', postIds.slice(0, 200));
  if (error) throw error;
  return (data ?? []).map((r: { post_id: string; from_user: string; to_user: string; phone: string }) => ({
    postId: r.post_id, fromUser: r.from_user, toUser: r.to_user, phone: r.phone,
  }));
}

export async function shareNumber(postId: string, toUser: string, phone: string): Promise<void> {
  const problem = phoneProblem(phone);
  if (problem) throw new Error(problem);
  const { error } = await need().from('carpool_contacts')
    .upsert({ post_id: postId, to_user: toUser, phone: phone.trim() }, { onConflict: 'post_id,from_user,to_user' });
  if (error) throw error;
}

export async function unshareNumber(postId: string, toUser: string): Promise<void> {
  const { error } = await need().from('carpool_contacts').delete().eq('post_id', postId).eq('to_user', toUser);
  if (error) throw error;
}

/** Asks the server to clear out old posts (a week after their event; general ones after 30 days). */
export async function purgeOldPosts(): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('purge_old_carpool');
}
