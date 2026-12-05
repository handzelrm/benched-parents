import { DIRECTIONS, isOpen, postHeadline, replyLine, type CarpoolPost } from './carpoolBoard';

/**
 * Background carpool alerts: new requests and offers on your teams' boards, and replies to your own
 * posts. "Seen" is what earlier checks (and the board in the app) already knew about, so each thing
 * alerts once. The first check only records what's there.
 */
export interface CarpoolSeen { posts: string[]; replies: string[] }
export interface CarpoolAlert { title: string; body: string; url: string }

export const replySeenKey = (postId: string, userId: string, createdAt: string) => `${postId}:${userId}:${createdAt}`;

export function seenOf(posts: CarpoolPost[]): CarpoolSeen {
  return {
    posts: posts.map((p) => p.id),
    replies: posts.flatMap((p) => p.replies.map((r) => replySeenKey(p.id, r.userId, r.createdAt))),
  };
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function carpoolNews(posts: CarpoolPost[], me: string, seen: CarpoolSeen | undefined, teamName: (key: string) => string | undefined): CarpoolAlert[] {
  if (!seen) return [];
  const oldPosts = new Set(seen.posts);
  const oldReplies = new Set(seen.replies);
  const out: CarpoolAlert[] = [];
  for (const p of posts) {
    const team = teamName(p.teamKey) ?? 'Your team';
    const event = p.eventTitle ? `${p.eventTitle}${p.eventStart ? ` · ${when(p.eventStart)}` : ''}` : 'Any event';
    if (!oldPosts.has(p.id) && p.postedBy !== me && isOpen(p)) {
      out.push({
        title: `${p.kind === 'need' ? 'Ride needed' : 'Seats offered'} · ${team}`,
        body: `${p.username ?? 'A parent'}: ${postHeadline(p)}\n${event}`,
        url: '/carpool',
      });
    }
    if (p.postedBy === me) {
      for (const r of p.replies) {
        if (r.userId === me || oldReplies.has(replySeenKey(p.id, r.userId, r.createdAt))) continue;
        out.push({
          title: `${r.username ?? 'A parent'} answered your carpool post`,
          body: `${replyLine(p.kind, r)} (${DIRECTIONS.find((d) => d.key === r.direction)?.label.toLowerCase()})\n${event}`,
          url: '/carpool',
        });
      }
    }
  }
  return out;
}

/** More than three at once → one summary. */
export function bundle(alerts: CarpoolAlert[]): CarpoolAlert[] {
  if (alerts.length <= 3) return alerts;
  return [{ title: `${alerts.length} carpool updates`, body: alerts.slice(0, 4).map((a) => a.title).join('\n'), url: '/carpool' }];
}
