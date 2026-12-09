import { supabase } from './supabase';

/**
 * Rink guest Wi-Fi that parents post for everyone (Supabase table rink_wifi, see
 * supabase/migrations/0003_rink_wifi.sql). Visible to every signed-in Benched Parents user.
 */
export interface RinkWifi {
  id: string;
  network: string;
  /** Empty for an open network. */
  password: string;
  note?: string;
  postedBy: string;
  /** The poster's username, if it loaded. */
  username?: string;
  createdAt: string;
  /** Who tapped "Still works", and when the latest tap was. */
  confirmedBy: string[];
  lastConfirmed?: string;
}

export type ReportReason = 'not_public' | 'wrong' | 'offensive' | 'other';
export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'wrong', label: 'Wrong or no longer works' },
  { key: 'not_public', label: 'Not the rink’s public Wi-Fi' },
  { key: 'offensive', label: 'Offensive or spam' },
  { key: 'other', label: 'Something else' },
];

export interface WifiDraft { network: string; password: string; note: string }

/** What's wrong with a post before sending it, or undefined. */
export function wifiProblem(d: WifiDraft): string | undefined {
  const network = d.network.trim();
  if (!network) return 'Enter the Wi-Fi network name.';
  if (network.length > 64) return 'Network names are at most 64 characters.';
  if (d.password.length > 128) return 'That password is too long.';
  if (d.note.trim().length > 200) return 'Keep the note under 200 characters.';
  return undefined;
}

interface Row {
  id: string; network: string; password: string; note: string | null; posted_by: string; created_at: string;
  profiles: { username: string } | { username: string }[] | null;
  wifi_confirms: { user_id: string; created_at: string }[] | null;
}

/** Posts that still work first: the newest "still works" tap or post date, newest first. */
export function rankWifi(posts: RinkWifi[]): RinkWifi[] {
  const fresh = (p: RinkWifi) => (p.lastConfirmed && p.lastConfirmed > p.createdAt ? p.lastConfirmed : p.createdAt);
  return [...posts].sort((a, b) => fresh(b).localeCompare(fresh(a)));
}

const need = () => { if (!supabase) throw new Error('Sign in to see and post rink Wi-Fi.'); return supabase; };

/** Posts for a rink, newest first. */
export async function loadRinkWifi(rinkKey: string): Promise<RinkWifi[]> {
  const { data, error } = await need().from('rink_wifi')
    .select('id, network, password, note, posted_by, created_at, profiles!rink_wifi_posted_by_fkey(username), wifi_confirms(user_id, created_at)')
    .eq('rink_key', rinkKey)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return rankWifi((data as unknown as Row[]).map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    const confirms = r.wifi_confirms ?? [];
    return {
      id: r.id, network: r.network, password: r.password, note: r.note ?? undefined,
      postedBy: r.posted_by, username: p?.username, createdAt: r.created_at,
      confirmedBy: confirms.map((c) => c.user_id),
      lastConfirmed: confirms.map((c) => c.created_at).sort().pop(),
    };
  }));
}

export async function postRinkWifi(rinkKey: string, rinkName: string, d: WifiDraft): Promise<void> {
  const problem = wifiProblem(d);
  if (problem) throw new Error(problem);
  const { error } = await need().from('rink_wifi').insert({
    rink_key: rinkKey, rink_name: rinkName.slice(0, 120),
    network: d.network.trim(), password: d.password, note: d.note.trim() || null,
  });
  if (error) throw error;
}

export async function removeRinkWifi(id: string): Promise<void> {
  const { error } = await need().from('rink_wifi').delete().eq('id', id);
  if (error) throw error;
}

/** "Still works" (on) or take it back (off). */
export async function confirmRinkWifi(id: string, on: boolean): Promise<void> {
  const sb = need();
  const { error } = on
    ? await sb.from('wifi_confirms').upsert({ post_id: id }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })
    : await sb.from('wifi_confirms').delete().eq('post_id', id);
  if (error) throw error;
}

/** Reports a post. It's hidden for you at once, and for everyone after three reports. */
export async function reportRinkWifi(id: string, reason: ReportReason): Promise<void> {
  const { error } = await need().from('wifi_reports').upsert({ post_id: id, reason }, { onConflict: 'post_id,user_id', ignoreDuplicates: true });
  if (error) throw error;
}

/** A friendly message for a failed load or post. */
export function wifiError(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/relation .*rink_wifi.* does not exist|could not find the table/i.test(m)) return 'Rink Wi-Fi isn’t set up on the server yet.';
  if (/(relation|table).*(wifi_confirms|wifi_reports).*does not exist/i.test(m)) return 'The server needs its latest setup (0004_sharing.sql) for this.';
  if (/network request failed|fetch/i.test(m)) return 'No connection. Try again when you’re online.';
  return m;
}
