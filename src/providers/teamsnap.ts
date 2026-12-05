import { saveSecrets } from '../lib/storage';
import { expiresSoon, refreshSecrets, TEAMSNAP_TOKEN_ENDPOINT } from '../lib/teamsnapAuth';
import type { ChatMessage, ChatThread, RosterMember, Rsvp, SportEvent, Team } from '../domain/types';
import { ProviderError, type ProviderAdapter, type ProviderContext } from './types';

/**
 * TeamSnap API v3 adapter (https://api.teamsnap.com/v3, Collection+JSON, OAuth2 bearer token).
 * Requires a TeamSnap developer application: set EXPO_PUBLIC_TEAMSNAP_CLIENT_ID.
 *
 * Schedules and RSVPs use documented v3 resources (teams, events, members, availabilities).
 *
 * Messaging uses the two conversation resources the public API exposes:
 *  - `messages`: team emails and alerts you received (read-only here, one "Messages" thread per team)
 *  - `forum_topics` / `forum_posts`: the team Message board (read + post, one thread per topic)
 * TeamSnap's real-time "Team Chat" runs on a separate private service that the public API
 * doesn't expose, so it still opens in the TeamSnap app.
 *
 * Parents are linked to their kids' member records through `contacts` (user_id → member_id),
 * not as members themselves; fetchTeams handles both. Field names for messages were confirmed
 * against live data; forum field mapping still accepts a few alternatives.
 */

const API = 'https://api.teamsnap.com/v3';

type CjItem = { href: string; data: { name: string; value: unknown }[]; links?: { rel: string; href: string }[] };

function toObj(item: CjItem): Record<string, any> {
  const o: Record<string, any> = { href: item.href };
  for (const d of item.data) o[d.name] = d.value;
  return o;
}

/** One renewal at a time per account, shared by the requests that need it. */
const renewing = new Map<string, Promise<boolean>>();

/** Renews the sign-in with the refresh token, if there is one. Updates ctx.secrets and storage. */
function renew(ctx: ProviderContext): Promise<boolean> {
  if (!ctx.secrets.refreshToken) return Promise.resolve(false);
  let p = renewing.get(ctx.account.id);
  if (!p) {
    p = refreshSecrets(ctx.secrets, TEAMSNAP_AUTH.clientId)
      .then(async (next) => {
        Object.assign(ctx.secrets, next);
        await saveSecrets(ctx.account.id, ctx.secrets);
        return true;
      })
      .catch(() => false)
      .finally(() => renewing.delete(ctx.account.id));
    renewing.set(ctx.account.id, p);
  }
  return p;
}

async function cj(ctx: ProviderContext, path: string, init?: RequestInit, retried = false): Promise<Record<string, any>[]> {
  if (!ctx.secrets.accessToken) throw new ProviderError('Sign in to TeamSnap again.', true);
  if (expiresSoon(ctx.secrets)) await renew(ctx);
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${ctx.secrets.accessToken}`,
      Accept: 'application/vnd.collection+json',
      'Content-Type': 'application/vnd.collection+json',
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    if (!retried && (await renew(ctx))) return cj(ctx, path, init, true);
    throw new ProviderError('TeamSnap sign-in expired.', true);
  }
  if (!res.ok) throw new ProviderError(`TeamSnap returned ${res.status}.`);
  const body = await res.json();
  return (body?.collection?.items ?? []).map(toObj);
}

// ---------- messaging helpers ----------

/** First non-empty value among several possible field names. */
function pick(o: Record<string, any>, names: string[]): any {
  for (const n of names) {
    const v = o[n];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function stripHtml(s: string): string {
  return s
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

/** TeamSnap sets read_at when a message has been read. */
const isUnread = (o: Record<string, any>) => ('read_at' in o ? !o.read_at : o.is_read === false);

const when = (o: Record<string, any>) => {
  const v = pick(o, ['created_at', 'sent_at', 'posted_at', 'updated_at']);
  return v ? new Date(v).toISOString() : new Date(0).toISOString();
};

/** A TeamSnap member as a roster line: name, jersey, position, player or staff. No contact details. */
export function toRosterMember(m: Record<string, any>): RosterMember {
  const name = [m.first_name, m.last_name].filter(Boolean).join(' ').trim() || 'Team member';
  const staff = !!m.is_non_player;
  return {
    id: String(m.id), name, firstName: m.first_name ?? undefined,
    jersey: m.jersey_number != null && String(m.jersey_number).trim() ? String(m.jersey_number).trim() : undefined,
    position: m.position ? String(m.position).trim() || undefined : undefined,
    role: staff ? 'staff' : 'player',
    title: staff ? (m.position ? String(m.position) : m.is_manager || m.is_owner ? 'Manager' : undefined) : undefined,
  };
}

/** Players by jersey number (no number last), then staff; then by name. */
export function byRoster(a: RosterMember, b: RosterMember): number {
  if (a.role !== b.role) return a.role === 'player' ? -1 : 1;
  const na = Number(a.jersey), nb = Number(b.jersey);
  const ha = a.jersey !== undefined && !Number.isNaN(na), hb = b.jersey !== undefined && !Number.isNaN(nb);
  if (ha !== hb) return ha ? -1 : 1;
  if (ha && hb && na !== nb) return na - nb;
  return a.name.localeCompare(b.name);
}

interface TeamCache { team: Team; names: Map<string, string>; mine: Set<string> }
const teamCache = new Map<string, TeamCache>();

async function loadTeamCache(ctx: ProviderContext, team: Team): Promise<TeamCache> {
  const members = await cj(ctx, `/members/search?team_id=${team.remoteId}`).catch(() => [] as Record<string, any>[]);
  const names = new Map(members.map((m) => [String(m.id), [m.first_name, m.last_name].filter(Boolean).join(' ') || 'Team member']));
  const mine = new Set((team.meta?.memberIds ?? team.meta?.memberId ?? '').split(',').filter(Boolean));
  const c = { team, names, mine };
  teamCache.set(team.id, c);
  return c;
}

function toMessage(threadId: string, o: Record<string, any>, c: TeamCache | undefined, kind: 'email' | 'post'): ChatMessage {
  // On `messages`, member_id is the RECIPIENT (you); the sender is sender_id (+ sender_type).
  const memberId = String(
    (kind === 'email'
      ? (o.sender_type == null || /member/i.test(String(o.sender_type)) ? o.sender_id : undefined)
      : pick(o, ['member_id', 'poster_member_id'])) ?? '',
  );
  const author =
    pick(o, ['sender_name', 'from_name', 'sender_display_name', 'poster_name', 'author_name', 'display_name']) ??
    c?.names.get(memberId) ??
    (kind === 'email' ? 'TeamSnap' : 'Team member');
  const subject = kind === 'email' ? pick(o, ['subject', 'title']) : undefined;
  const body = stripHtml(String(pick(o, kind === 'email' ? ['body', 'message', 'text', 'preview', 'snippet'] : ['message', 'body', 'text']) ?? ''));
  return {
    id: `${threadId}:${o.id}`,
    threadId,
    author: String(author),
    text: subject && !body.startsWith(subject) ? `${subject}\n\n${body}`.trim() : body || subject || '(no text)',
    sentAt: when(o),
    mine: !!memberId && !!c?.mine.has(memberId),
  };
}

const RSVP_CODE: Record<Exclude<Rsvp, 'none'>, number> = { yes: 1, no: 0, maybe: 2 };
const CODE_RSVP: Record<number, Rsvp> = { 1: 'yes', 0: 'no', 2: 'maybe' };

export const teamsnapAdapter: ProviderAdapter = {
  capabilities: { schedule: true, chatRead: true, chatSend: true, rsvp: true },

  async fetchRoster(ctx, team) {
    const members = await cj(ctx, `/members/search?team_id=${team.remoteId}`);
    return members.map((m) => toRosterMember(m)).sort(byRoster);
  },

  async fetchTeams(ctx) {
    const [me] = await cj(ctx, '/me');
    if (!me) throw new ProviderError('Could not load your TeamSnap profile.');
    const teams = await cj(ctx, `/teams/search?user_id=${me.id}`);
    // Members linked to this user: the player themself, or (for parents) the kids they manage.
    let members = await cj(ctx, `/members/search?user_id=${me.id}`).catch(() => [] as Record<string, any>[]);
    // Parents are usually attached to their kid's member record as a *contact*, not as a member.
    const contacts = await cj(ctx, `/contacts/search?user_id=${me.id}`).catch(() => [] as Record<string, any>[]);
    const known = new Set(members.map((m) => String(m.id)));
    const viaContact = [...new Set(contacts.map((c) => String(c.member_id ?? '')).filter((id) => id && !known.has(id)))];
    if (viaContact.length) {
      const extra = await cj(ctx, `/members/search?id=${viaContact.join(',')}`).catch(() => [] as Record<string, any>[]);
      members = [...members, ...extra];
    }
    return teams
      .filter((t) => !t.is_retired)
      .map<Team>((t) => {
        const mine = members.filter((x) => String(x.team_id) === String(t.id));
        const m = mine.find((x) => !x.is_non_player) ?? mine[0];
        return {
          id: `${ctx.account.id}:${t.id}`,
          accountId: ctx.account.id,
          provider: 'teamsnap',
          remoteId: String(t.id),
          name: t.name,
          sport: t.sport_name ?? undefined,
          suggestedKid: m?.first_name ?? undefined,
          meta: m ? { memberId: String(m.id), memberIds: mine.map((x) => String(x.id)).join(',') } : undefined,
        };
      });
  },

  async fetchEvents(ctx, teams, range) {
    const all: SportEvent[] = [];
    for (const team of teams) {
      const items = await cj(
        ctx,
        `/events/search?team_id=${team.remoteId}&started_after=${encodeURIComponent(range.from.toISOString())}` +
          `&started_before=${encodeURIComponent(range.to.toISOString())}`,
      );
      let availability: Record<string, any>[] = [];
      if (team.meta?.memberId) {
        availability = await cj(ctx, `/availabilities/search?team_id=${team.remoteId}&member_id=${team.meta.memberId}`).catch(() => []);
      }
      for (const e of items) {
        if (e.is_canceled) continue;
        const av = availability.find((a) => String(a.event_id) === String(e.id));
        all.push({
          id: `${ctx.account.id}:${e.id}`,
          accountId: ctx.account.id,
          teamId: team.id,
          provider: 'teamsnap',
          remoteId: String(e.id),
          title: e.formatted_title || e.name || (e.is_game ? `Game vs ${e.opponent_name ?? 'TBD'}` : 'Practice'),
          kind: e.is_game ? 'game' : /practice/i.test(e.name ?? '') ? 'practice' : 'event',
          opponent: e.opponent_name ?? undefined,
          homeAway: e.game_type === 'Home' ? 'home' : e.game_type === 'Away' ? 'away' : undefined,
          start: e.start_date,
          end: e.end_date ?? undefined,
          allDay: !!e.is_tbd,
          location: e.location_name ?? undefined,
          notes: e.notes ?? undefined,
          arriveMinutesEarly: e.minutes_to_arrive_early ?? undefined,
          uniform: e.uniform || undefined,
          locationDetails: e.additional_location_details || undefined,
          rsvp: av ? CODE_RSVP[av.status_code] ?? 'none' : 'none',
          canRsvp: !!av,
          meta: av ? { availabilityHref: av.href } : undefined,
        });
      }
    }
    return all;
  },

  async fetchThreads(ctx, teams) {
    const threads: ChatThread[] = [];
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    for (const team of teams) {
      const c = await loadTeamCache(ctx, team);
      const base = { accountId: ctx.account.id, teamId: team.id, provider: 'teamsnap' as const, externalUrl: 'https://go.teamsnap.com' };

      // Team emails & alerts → one read-only "Messages" thread.
      try {
        const msgs = await cj(ctx, `/messages/search?team_id=${team.remoteId}&page_size=50`);
        if (msgs.length) {
          const id = `${ctx.account.id}:msg:${team.remoteId}`;
          const list = msgs.map((o) => toMessage(id, o, c, 'email')).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
          const last = list[list.length - 1];
          threads.push({
            ...base, id, remoteId: `msg:${team.remoteId}`, title: `${team.name} · Messages`,
            lastMessage: last, updatedAt: last.sentAt,
            unread: msgs.filter(isUnread).length,
            canSend: false,
            readOnlyNote: 'Team emails and alerts are read-only here. To reply, post on a Message board topic.',
          });
        }
      } catch (e) {
        // Offline / network errors must fail the sync so saved chats are kept, not wiped.
        if (!(e instanceof ProviderError)) throw e;
        console.log(`[teamsnap] messages unavailable for team ${team.remoteId}: ${String(e)}`);
      }

      // Message board → one thread per topic, newest activity first.
      try {
        const topics = await cj(ctx, `/forum_topics/search?team_id=${team.remoteId}`);
        let posts = await cj(ctx, `/forum_posts/search?team_id=${team.remoteId}&page_size=200`).catch(() => null);
        if (!posts) {
          posts = [];
          for (const t of topics.slice(0, 10)) posts.push(...(await cj(ctx, `/forum_posts/search?forum_topic_id=${t.id}`).catch(() => [])));
        }
        for (const t of topics) {
          const id = `${ctx.account.id}:topic:${t.id}`;
          const mine = posts.filter((p) => String(p.forum_topic_id) === String(t.id)).map((p) => toMessage(id, p, c, 'post'))
            .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
          const last = mine[mine.length - 1];
          threads.push({
            ...base, id, remoteId: `topic:${t.id}`, title: String(pick(t, ['title', 'name']) ?? 'Message board'),
            lastMessage: last, updatedAt: last?.sentAt ?? when(t),
            unread: mine.filter((m) => !m.mine && new Date(m.sentAt).getTime() > weekAgo).length,
            canSend: !!team.meta?.memberId,
          });
        }
      } catch (e) {
        // Offline / network errors must fail the sync so saved chats are kept, not wiped.
        if (!(e instanceof ProviderError)) throw e;
        console.log(`[teamsnap] message board unavailable for team ${team.remoteId}: ${String(e)}`);
      }
    }
    return threads;
  },

  async fetchMessages(ctx, thread, opts) {
    const c = teamCache.get(thread.teamId);
    const [kind, rid] = thread.remoteId.split(':');
    if (kind === 'msg') {
      const msgs = await cj(ctx, `/messages/search?team_id=${rid}&page_size=50`);
      // Best effort: mark unread ones read in TeamSnap too (not when only loading them for search).
      for (const o of opts?.markRead === false ? [] : msgs.filter(isUnread)) {
        cj(ctx, '/messages/mark_message_as_read', { method: 'POST', body: JSON.stringify({ id: o.id }) }).catch(() => {});
      }
      return msgs.map((o) => toMessage(thread.id, o, c, 'email')).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    }
    const posts = await cj(ctx, `/forum_posts/search?forum_topic_id=${rid}&page_size=200`);
    return posts.map((p) => toMessage(thread.id, p, c, 'post')).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  },

  async sendMessage(ctx, thread, text) {
    const [kind, topicId] = thread.remoteId.split(':');
    if (kind !== 'topic') throw new ProviderError('Replies go on the Message board.');
    const c = teamCache.get(thread.teamId);
    const memberId = c?.team.meta?.memberId;
    if (!memberId) throw new ProviderError("Couldn't find your member record on this team.");
    const [created] = await cj(ctx, '/forum_posts', {
      method: 'POST',
      body: JSON.stringify({ template: { data: [
        { name: 'forum_topic_id', value: Number(topicId) },
        { name: 'member_id', value: Number(memberId) },
        { name: 'message', value: text },
        { name: 'broadcast_to_team', value: false },
      ] } }),
    });
    if (!created) throw new ProviderError('TeamSnap did not confirm the post.');
    return { ...toMessage(thread.id, created, c, 'post'), mine: true, text: text };
  },

  async createThread(ctx, team, title, text) {
    if (!teamCache.has(team.id)) await loadTeamCache(ctx, team); // sendMessage needs it
    const memberId = team.meta?.memberId;
    if (!memberId) throw new ProviderError("Couldn't find your member record on this team.");
    const [topic] = await cj(ctx, '/forum_topics', {
      method: 'POST',
      body: JSON.stringify({ template: { data: [
        { name: 'team_id', value: Number(team.remoteId) },
        { name: 'member_id', value: Number(memberId) },
        { name: 'title', value: title },
        { name: 'is_announcement', value: false },
      ] } }),
    });
    if (!topic) throw new ProviderError('TeamSnap did not create the topic.');
    const id = `${ctx.account.id}:topic:${topic.id}`;
    const thread: ChatThread = {
      id, accountId: ctx.account.id, teamId: team.id, provider: 'teamsnap', remoteId: `topic:${topic.id}`,
      title, updatedAt: new Date().toISOString(), unread: 0, canSend: true, externalUrl: 'https://go.teamsnap.com',
    };
    const first = await teamsnapAdapter.sendMessage!(ctx, thread, text);
    return { ...thread, lastMessage: first, updatedAt: first.sentAt };
  },

  async setRsvp(ctx, event, _team, status) {
    const href = event.meta?.availabilityHref;
    if (!href) throw new ProviderError('RSVP is not available for this event.');
    await cj(ctx, href, {
      method: 'PATCH',
      body: JSON.stringify({ template: { data: [{ name: 'status_code', value: status === 'none' ? null : RSVP_CODE[status] }] } }),
    });
  },
};

export const TEAMSNAP_AUTH = {
  authorizationEndpoint: 'https://auth.teamsnap.com/oauth/authorize',
  tokenEndpoint: TEAMSNAP_TOKEN_ENDPOINT,
  scopes: ['read', 'write'],
  clientId: process.env.EXPO_PUBLIC_TEAMSNAP_CLIENT_ID ?? '',
};
