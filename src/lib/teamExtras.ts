import type { SportEvent } from '../domain/types';
import { supabase } from './supabase';

/**
 * Things team parents share in Benched Parents (0008_team_extras.sql), seen only by Benched Parents users with
 * the team connected: game details (jersey, locker room, rink or field), who's bringing the kid
 * snack and what to the tailgate, and links to the team's photo albums and videos.
 */
const need = () => { if (!supabase) throw new Error('Sign in first.'); return supabase; };
const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v ?? undefined);
const tidy = (s: string | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// ---- game details ----

export interface GameDetails { jersey?: string; lockerRoom?: string; rink?: string; updatedBy?: string; updatedAt?: string }

export const JERSEY_CHOICES = ['White', 'Light', 'Dark', 'Black', 'Red', 'Blue', 'Green', 'Gold'];

/** What the team app says, guessed from TeamSnap's uniform field and location details. */
export function fromTeamApp(e: Pick<SportEvent, 'uniform' | 'homeAway' | 'locationDetails'>): GameDetails {
  const d = e.locationDetails ?? '';
  const locker = /locker(?:\s*room)?\s*[:#-]?\s*([A-Za-z0-9]{1,6})\b/i.exec(d)?.[1];
  const rink = /\b((?:rink|sheet|pad|field|court|diamond)\s*[:#-]?\s*[A-Za-z0-9]{1,10})\b/i.exec(d)?.[1];
  return {
    jersey: e.uniform?.trim() || undefined,
    lockerRoom: locker ? `Locker room ${locker}` : undefined,
    rink: rink ? rink.replace(/\s*[:#-]\s*/, ' ').replace(/^\w/, (c) => c.toUpperCase()) : undefined,
  };
}

/** What to show: what a parent set, else what the team app says. */
export function mergeDetails(app: GameDetails, shared: GameDetails | undefined): { value: GameDetails; source: Record<'jersey' | 'lockerRoom' | 'rink', 'parent' | 'app' | undefined> } {
  const pick = (k: 'jersey' | 'lockerRoom' | 'rink') => (shared?.[k] ? 'parent' : app[k] ? 'app' : undefined);
  return {
    value: { jersey: shared?.jersey || app.jersey, lockerRoom: shared?.lockerRoom || app.lockerRoom, rink: shared?.rink || app.rink },
    source: { jersey: pick('jersey'), lockerRoom: pick('lockerRoom'), rink: pick('rink') },
  };
}

export async function loadGameDetails(teamKey: string, eventKey: string): Promise<GameDetails | undefined> {
  const { data, error } = await need().from('event_details')
    .select('jersey, locker_room, rink, updated_at, profiles!event_details_updated_by_fkey(username)').eq('team_key', teamKey).eq('event_key', eventKey).maybeSingle();
  if (error) throw error;
  if (!data) return undefined;
  const r = data as unknown as { jersey: string | null; locker_room: string | null; rink: string | null; updated_at: string; profiles: { username: string } | { username: string }[] | null };
  return { jersey: r.jersey ?? undefined, lockerRoom: r.locker_room ?? undefined, rink: r.rink ?? undefined, updatedBy: one(r.profiles)?.username, updatedAt: r.updated_at };
}

export async function saveGameDetails(teamKey: string, eventKey: string, d: GameDetails): Promise<void> {
  const me = (await need().auth.getSession()).data.session?.user.id;
  const { error } = await need().from('event_details').upsert({
    team_key: teamKey, event_key: eventKey, updated_by: me, updated_at: new Date().toISOString(),
    jersey: tidy(d.jersey, 40) || null, locker_room: tidy(d.lockerRoom, 40) || null, rink: tidy(d.rink, 60) || null,
  }, { onConflict: 'team_key,event_key' });
  if (error) throw error;
}

// ---- sign-ups ----

export type SignupList = 'snack' | 'tailgate';

export const SIGNUP_LISTS: { key: SignupList; label: string; icon: string; hint: string }[] = [
  { key: 'snack', label: 'Kid snack', icon: 'nutrition-outline', hint: 'Snack and drinks for the kids after the game' },
  { key: 'tailgate', label: 'Tailgate', icon: 'flame-outline', hint: "What parents are bringing to the tailgate" },
];

export const SUGGESTED: Record<SignupList, string[]> = {
  snack: ['Team snack', 'Drinks / juice boxes', 'Gatorade', 'Water bottles', 'Fruit (oranges, grapes)', 'Napkins / wipes'],
  tailgate: [
    'Plates', 'Utensils', 'Napkins', 'Cups', 'Table', 'Chairs', 'Canopy / tent', 'Grill', 'Cooler with ice',
    'Gatorade', 'Water', 'Soda', 'Coffee', 'Burgers / hot dogs', 'Buns', 'Condiments', 'Chips', 'Dessert', 'Trash bags',
  ],
};

export interface SignupItem {
  id?: string; // undefined: a suggestion nobody has added or claimed yet
  list: SignupList;
  item: string;
  note?: string;
  addedBy?: string;
  claimedBy?: string;
  claimer?: string;
}

const norm = (s: string) => s.trim().toLowerCase();

/** The full list for an event: everything added or claimed, plus the suggestions not yet on it. */
export function signupView(rows: SignupItem[], list: SignupList): SignupItem[] {
  const mine = rows.filter((r) => r.list === list);
  const have = new Set(mine.map((r) => norm(r.item)));
  const suggested = SUGGESTED[list].filter((s) => !have.has(norm(s))).map((item) => ({ list, item }));
  const order = (r: SignupItem) => (r.claimedBy ? 1 : r.id ? 0 : 2); // needed, then claimed, then ideas
  return [...mine, ...suggested].sort((a, b) => order(a) - order(b));
}

export function signupSummary(rows: SignupItem[], list: SignupList): string {
  const claimed = rows.filter((r) => r.list === list && r.claimedBy);
  const open = rows.filter((r) => r.list === list && !r.claimedBy).length;
  if (list === 'snack') {
    const snack = claimed.find((r) => /snack/i.test(r.item)) ?? claimed[0];
    return snack ? `${snack.claimer ?? 'A parent'}: ${snack.item}${claimed.length > 1 ? ` +${claimed.length - 1} more` : ''}` : 'Nobody signed up yet';
  }
  if (!claimed.length) return open ? `${open} item${open === 1 ? '' : 's'} needed` : 'Nobody signed up yet';
  return `${claimed.length} item${claimed.length === 1 ? '' : 's'} claimed${open ? ` · ${open} still needed` : ''}`;
}

export async function loadSignups(teamKey: string, eventKey: string): Promise<SignupItem[]> {
  const { data, error } = await need().from('event_signups')
    .select('id, list, item, note, added_by, claimed_by, claimer:profiles!event_signups_claimed_by_fkey(username)')
    .eq('team_key', teamKey).eq('event_key', eventKey).order('created_at');
  if (error) throw error;
  return (data as unknown as { id: string; list: SignupList; item: string; note: string | null; added_by: string; claimed_by: string | null;
    claimer: { username: string } | { username: string }[] | null }[]).map((r) => ({
    id: r.id, list: r.list, item: r.item, note: r.note ?? undefined, addedBy: r.added_by, claimedBy: r.claimed_by ?? undefined, claimer: one(r.claimer)?.username,
  }));
}

interface EventRef { teamKey: string; eventKey: string; eventStart?: string }

/** Claim an item: a suggestion or new item becomes a row; an open row becomes yours. */
export async function claim(ev: EventRef, it: SignupItem, note = ''): Promise<void> {
  const me = (await need().auth.getSession()).data.session?.user.id;
  if (!me) throw new Error('Sign in first.');
  const now = new Date().toISOString();
  if (it.id) {
    const { data, error } = await need().from('event_signups').update({ claimed_by: me, claimed_at: now, note: tidy(note, 120) || it.note || null })
      .eq('id', it.id).is('claimed_by', null).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Someone just signed up for that.');
    return;
  }
  const { error } = await need().from('event_signups').insert({
    team_key: ev.teamKey, event_key: ev.eventKey, event_start: ev.eventStart ?? null, list: it.list, item: tidy(it.item, 60),
    note: tidy(note, 120) || null, claimed_by: me, claimed_at: now,
  });
  if (error) throw /duplicate key/i.test(error.message) ? new Error('Someone just signed up for that.') : error;
}

/** Add an item the event still needs (nobody's bringing it yet). */
export async function addNeeded(ev: EventRef, list: SignupList, item: string): Promise<void> {
  const name = tidy(item, 60);
  if (!name) throw new Error('Name the item.');
  const { error } = await need().from('event_signups').insert({
    team_key: ev.teamKey, event_key: ev.eventKey, event_start: ev.eventStart ?? null, list, item: name,
  });
  if (error) throw /duplicate key/i.test(error.message) ? new Error("That's already on the list.") : error;
}

/** Let go of your claim: an item you added yourself goes away, one someone else added is open again. */
export async function unclaim(it: SignupItem, me: string): Promise<void> {
  if (!it.id) return;
  const q = it.addedBy === me
    ? need().from('event_signups').delete().eq('id', it.id)
    : need().from('event_signups').update({ claimed_by: null, claimed_at: null, note: null }).eq('id', it.id);
  const { error } = await q;
  if (error) throw error;
}

export async function removeNeeded(it: SignupItem): Promise<void> {
  if (!it.id) return;
  const { error } = await need().from('event_signups').delete().eq('id', it.id);
  if (error) throw error;
}

// ---- photo and video links ----

export type MediaKind = 'photos' | 'videos' | 'donations';
export interface MediaLink { id: string; kind: MediaKind; title: string; url: string; postedBy: string; username?: string; createdAt: string }

/** A web address for a link: https only (http becomes https); undefined if it isn't one. */
export function cleanUrl(raw: string): string | undefined {
  let s = raw.trim();
  if (!s) return undefined;
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  s = s.replace(/^http:\/\//i, 'https://');
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || s.length > 500) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** "photos.google.com" → "Google Photos" etc., for a default title. */
export function siteName(url: string): string {
  const h = new URL(url).hostname.replace(/^www\./, '');
  const known: [RegExp, string][] = [
    [/photos\.(google|app\.goo)/, 'Google Photos'], [/goo\.gl/, 'Google Photos'], [/icloud\.com/, 'iCloud'], [/shutterfly/, 'Shutterfly'],
    [/smugmug/, 'SmugMug'], [/flickr/, 'Flickr'], [/dropbox/, 'Dropbox'], [/drive\.google/, 'Google Drive'], [/amazon\./, 'Amazon Photos'],
    [/youtu\.?be/, 'YouTube'], [/vimeo/, 'Vimeo'], [/hudl/, 'Hudl'], [/livebarn/, 'LiveBarn'], [/gamechanger|gc\.com/, 'GameChanger'],
    [/blacktop|bfrnetwork/, 'BlackBear TV'], [/facebook|fb\.watch/, 'Facebook'],
    [/gofundme/, 'GoFundMe'], [/venmo/, 'Venmo'], [/paypal/, 'PayPal'], [/givebutter/, 'Givebutter'], [/snap-raise|snapraise/, 'Snap! Raise'], [/square\.(link|site)/, 'Square'],
  ];
  return known.find(([re]) => re.test(h))?.[1] ?? h;
}

export async function loadMedia(teamKey: string): Promise<MediaLink[]> {
  const { data, error } = await need().from('team_media_links')
    .select('id, kind, title, url, posted_by, created_at, profiles!team_media_links_posted_by_fkey(username)').eq('team_key', teamKey).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data as unknown as { id: string; kind: MediaKind; title: string; url: string; posted_by: string; created_at: string;
    profiles: { username: string } | { username: string }[] | null }[]).map((r) => ({
    id: r.id, kind: r.kind, title: r.title, url: r.url, postedBy: r.posted_by, username: one(r.profiles)?.username, createdAt: r.created_at,
  }));
}

export async function addMedia(teamKey: string, kind: MediaKind, title: string, rawUrl: string): Promise<void> {
  const url = cleanUrl(rawUrl);
  if (!url) throw new Error("That doesn't look like a web link.");
  const { error } = await need().from('team_media_links').insert({ team_key: teamKey, kind, title: tidy(title, 80) || siteName(url), url });
  if (error) throw error;
}

export async function removeMedia(id: string): Promise<void> {
  const { error } = await need().from('team_media_links').delete().eq('id', id);
  if (error) throw error;
}

export function extrasError(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/could not find the table|(event_details|event_signups|team_media_links).*does not exist/i.test(m)) return 'The server needs its latest setup (0008_team_extras.sql) for this.';
  if (/row-level security/i.test(m)) return "You can only do this for teams you've connected in Benched Parents.";
  if (/network request failed|fetch/i.test(m)) return 'No connection. Try again when you’re online.';
  return m;
}
