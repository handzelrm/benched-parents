import { supabase } from './supabase';

/**
 * Report and block for what other parents post (see 0007_safety_and_gear.sql). Blocking hides each
 * parent's carpool posts, replies and family profile from the other. Three reports from different
 * parents hide a post, reply or profile for everyone but its owner.
 */
export type ReportKind = 'carpool_post' | 'carpool_reply' | 'family_profile' | 'media_link';
export type ReportReason = 'spam' | 'inappropriate' | 'not_on_team' | 'safety' | 'other';

export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'inappropriate', label: 'Rude or inappropriate' },
  { key: 'safety', label: 'Safety concern' },
  { key: 'not_on_team', label: 'Not a parent on this team' },
  { key: 'spam', label: 'Spam or ad' },
  { key: 'other', label: 'Something else' },
];

/** The id a reply is reported by: post and replier. */
export const replyTarget = (postId: string, userId: string) => `${postId}:${userId}`;

export interface Blocked { userId: string; username?: string }

const need = () => { if (!supabase) throw new Error('Sign in first.'); return supabase; };

export async function report(kind: ReportKind, targetId: string, targetUser: string | undefined, reason: ReportReason, note = ''): Promise<void> {
  const { error } = await need().from('content_reports').insert({
    kind, target_id: targetId, target_user: targetUser ?? null, reason, note: note.trim().slice(0, 300) || null,
  });
  if (error && !/duplicate key/i.test(error.message)) throw error; // reporting twice is fine
}

export async function block(userId: string): Promise<void> {
  const { error } = await need().from('user_blocks').upsert({ blocked: userId }, { onConflict: 'blocker,blocked', ignoreDuplicates: true });
  if (error) throw error;
}

export async function unblock(userId: string): Promise<void> {
  const { error } = await need().from('user_blocks').delete().eq('blocked', userId);
  if (error) throw error;
}

export async function loadBlocked(): Promise<Blocked[]> {
  const { data, error } = await need().from('user_blocks').select('blocked, profiles!user_blocks_blocked_fkey(username)').order('created_at');
  if (error) throw error;
  return (data ?? []).map((r: { blocked: string; profiles: { username: string } | { username: string }[] | null }) => ({
    userId: r.blocked, username: (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles)?.username,
  }));
}

export function safetyError(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/could not find the table|user_blocks|content_reports.*does not exist/i.test(m)) return 'The server needs its latest setup (0007_safety_and_gear.sql) for this.';
  if (/network request failed|fetch/i.test(m)) return 'No connection. Try again when you’re online.';
  return m;
}
