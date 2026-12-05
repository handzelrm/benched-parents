import type { StatsLink } from '../lib/statsLinks';
import type { TeamStats } from '../lib/statsImport';
import { rinkKey, rinkName, type RinkRating } from '../lib/rinks';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Account, ChatMessage, ChatThread, Kid, ProviderId, Rsvp, SportEvent, Team, RosterMember } from '../domain/types';
import { addDays, startOfDay, uid } from '../lib/dates';
import { guessKids } from '../lib/kidGuess';
import { NotificationCapture } from '../../modules/sideline-notifications';
import { buildGcThreads, GC_ACCOUNT, toChatMessages, useGcCapture } from './gcChat';
import { buildTsThreads, TS_ACCOUNT, tsMessages } from './tsChat';
import { deleteSecrets, loadSecrets, loadState, saveSecrets, saveState } from '../lib/storage';
import { adapterFor, EXTERNAL_URL } from '../providers';
import { forgetAccount, recordSchedule } from '../background/scheduleWatch';
import type { ProviderContext } from '../providers/types';
import { KID_COLORS } from '../theme';
import { teamShareKey, type LocalFamily } from '../lib/familyShare';
import { linkTeams } from '../lib/carpoolBoard';
import { useAuth } from './AuthContext';
import { useFamily } from './useFamily';
import { useRinkShare } from './useRinkShare';
import { syncPhoneCalendar } from '../lib/phoneCalendar';
import { eventShareKey } from '../lib/familyShare';
import { remindable } from '../lib/leaveBy';
import { notificationsAllowed, scheduleLeaveReminders, type LeaveReminder } from '../lib/leaveReminders';
import { loadRinkWifi } from '../lib/rinkWifi';
import { useLeaveBy } from './useLeaveBy';
import { useGear } from './useGear';
import { updateWidget } from '../widget/updateWidget';
import type { WidgetItem } from '../widget/widgetData';

export interface Filter {
  kidIds: string[];
  sources: ProviderId[];
}

interface Persisted {
  accounts: Account[];
  kids: Kid[];
  teamKids: Record<string, string[]>;
  hiddenTeams: string[];
  /** Inactive teams the user chose to keep showing anyway. */
  shownTeams: string[];
  /** GameChanger chat conversation → team the user linked it to (when name matching wasn't enough). */
  gcLinks: Record<string, string>;
  readAt: Record<string, string>;
  /** Parents' own rink ratings, by rink key (see lib/rinks). */
  rinkRatings?: Record<string, RinkRating>;
  /** Stats links per team (league stats, GameSheet, rankings), by team id. */
  statsLinks?: Record<string, StatsLink[]>;
  /** One stats link per player, by playerStatsKey(team, member). */
  playerStats?: Record<string, string>;
  /** Stats imported from a league export, by team id (see lib/statsImport). */
  teamStats?: Record<string, TeamStats>;
  cache: { teams: Team[]; events: SportEvent[]; threads: ChatThread[] };
}

const EMPTY: Persisted = {
  accounts: [], kids: [], teamKids: {}, hiddenTeams: [], shownTeams: [], gcLinks: {}, readAt: {},
  cache: { teams: [], events: [], threads: [] },
};

const REFRESH_MS = 5 * 60 * 1000;
const INACTIVE_DAYS = 90;

function useDataStore() {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Persisted>(EMPTY);
  const [filter, setFilter] = useState<Filter>({ kidIds: [], sources: [] });
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Accounts whose sign-in expired and couldn't be renewed. */
  const [signedOut, setSignedOut] = useState<Record<string, boolean>>({});
  /** When each TeamSnap sign-in expires (ms), when TeamSnap said; read from secure storage. */
  const [signInUntil, setSignInUntil] = useState<Record<string, number>>({});
  const readExpiry = useCallback(async () => {
    const out: Record<string, number> = {};
    for (const a of ref.current.accounts.filter((x) => x.provider === 'teamsnap' && x.config.mode === 'api')) {
      const at = Number((await loadSecrets(a.id)).expiresAt);
      if (at > 0) out[a.id] = at;
    }
    setSignInUntil(out);
  }, []);
  const ref = useRef(data);
  ref.current = data;

  // GameChanger chat captured from this phone's notifications (Android only).
  const gc = useGcCapture();
  const reloadGc = gc.reload;
  const gcThreads = useMemo(
    () => buildGcThreads(gc.messages, data.cache.teams, data.gcLinks ?? {}, data.readAt),
    [gc.messages, data.cache.teams, data.gcLinks, data.readAt],
  );
  const tsThreads = useMemo(
    () => buildTsThreads(gc.messages, data.cache.teams, data.readAt),
    [gc.messages, data.cache.teams, data.readAt],
  );
  /** Chats collected from notifications on this phone (GameChanger + TeamSnap Team Chat). */
  const noteThreads = useMemo(() => [...gcThreads, ...tsThreads], [gcThreads, tsThreads]);
  const gcRef = useRef(noteThreads);
  gcRef.current = noteThreads;

  // ---- load / persist ----
  useEffect(() => {
    loadState<Persisted>().then((s) => {
      if (s) setData({ ...EMPTY, ...s, cache: { ...EMPTY.cache, ...s.cache } });
      setReady(true);
    });
  }, []);
  useEffect(() => { if (ready) saveState(data); }, [data, ready]);

  const ctxFor = useCallback(async (accountId: string): Promise<ProviderContext | null> => {
    const account = ref.current.accounts.find((a) => a.id === accountId);
    return account ? { account, secrets: await loadSecrets(account.id) } : null;
  }, []);

  // ---- sync every account into one merged view ----
  const inFlight = useRef(false);
  const lastSync = useRef(0);

  /** `force` is for pull-to-refresh and new accounts; automatic triggers skip if a sync just ran or is running. */
  const refresh = useCallback(async (accountIds?: string[], force = false) => {
    if (!accountIds && !force && (inFlight.current || Date.now() - lastSync.current < 60_000)) return;
    if (!accountIds) inFlight.current = true;
    setRefreshing(true);
    const range = { from: addDays(startOfDay(new Date()), -14), to: addDays(new Date(), 90) };
    const targets = ref.current.accounts.filter((a) => !accountIds || accountIds.includes(a.id));
    const results = await Promise.all(targets.map(async (account) => {
      const adapter = adapterFor(account.provider, account.config.mode);
      const ctx = { account, secrets: await loadSecrets(account.id) };
      try {
        const teams = await adapter.fetchTeams(ctx);
        const [events, threads] = await Promise.all([
          adapter.fetchEvents(ctx, teams, range),
          adapter.fetchThreads?.(ctx, teams) ?? Promise.resolve([] as ChatThread[]),
        ]);
        return { account, teams, events, threads, error: undefined as string | undefined, reauth: false };
      } catch (e: any) {
        return { account, teams: null, events: null, threads: null, error: String(e?.message ?? e), reauth: !!e?.needsReauth };
      }
    }));

    // Keep the change-alert snapshot current with what the user can see in the app.
    for (const r of results) if (!r.error) recordSchedule(r.account.id, r.events!).catch(() => {});

    setErrors((prev) => {
      const next = { ...prev };
      for (const r of results) { if (r.error) next[r.account.id] = r.error; else delete next[r.account.id]; }
      return next;
    });
    readExpiry();
    setSignedOut((prev) => {
      const next = { ...prev };
      for (const r of results) { if (r.reauth) next[r.account.id] = true; else delete next[r.account.id]; }
      return next;
    });

    setData((prev) => {
      const refreshed = new Set(results.filter((r) => !r.error).map((r) => r.account.id));
      const keep = <T extends { accountId: string }>(xs: T[]) => xs.filter((x) => !refreshed.has(x.accountId));
      const ok = results.filter((r) => !r.error);
      const teams = [...keep(prev.cache.teams), ...ok.flatMap((r) => r.teams!)];
      const events = [...keep(prev.cache.events), ...ok.flatMap((r) => r.events!)];
      const threads = [...keep(prev.cache.threads), ...ok.flatMap((r) => r.threads!)];

      // Attach new teams to kids: explicit choice at connect time, else provider's roster hint.
      const kids = [...prev.kids];
      const teamKids = { ...prev.teamKids };
      for (const r of ok) {
        for (const t of r.teams!) {
          if (teamKids[t.id]) continue;
          if (r.account.kidIds?.length) { teamKids[t.id] = r.account.kidIds; continue; }
          if (t.suggestedKid) {
            let kid = kids.find((k) => k.name.toLowerCase() === t.suggestedKid!.toLowerCase());
            if (!kid) {
              kid = { id: uid('k'), name: t.suggestedKid, color: KID_COLORS[kids.length % KID_COLORS.length] };
              kids.push(kid);
            }
            teamKids[t.id] = [kid.id];
          }
        }
      }
      // Second pass, after roster-based matches: guess remaining teams (e.g. GameChanger) by name.
      const owners = (id: string) => (teamKids[id] ?? []).map((k) => kids.find((x) => x.id === k)).filter(Boolean) as Kid[];
      for (const r of ok) {
        for (const t of r.teams!) {
          if (teamKids[t.id]) continue;
          const g = guessKids(t.name, kids, teams, owners, t.id);
          if (g.length) teamKids[t.id] = g;
        }
      }
      return { ...prev, kids, teamKids, cache: { teams, events, threads } };
    });
    if (!accountIds) { inFlight.current = false; lastSync.current = Date.now(); }
    setRefreshing(false);
  }, [readExpiry]);

  // Refresh on launch, when returning to the app, and every few minutes while open.
  useEffect(() => {
    if (!ready) return;
    refresh();
    const timer = setInterval(() => refresh(), REFRESH_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [ready, refresh]);

  // ---- accounts ----
  const addAccount = useCallback(async (provider: ProviderId, label: string, config: Record<string, string>, secrets: Record<string, string> = {}, kidIds?: string[]) => {
    const account: Account = { id: uid('a'), provider, label, config, kidIds, createdAt: new Date().toISOString() };
    await saveSecrets(account.id, secrets);
    ref.current = { ...ref.current, accounts: [...ref.current.accounts, account] };
    setData(ref.current);
    await refresh([account.id]);
    return account;
  }, [refresh]);

  /** Signing in again: new tokens for an existing account, so its teams, kids and settings stay. */
  const updateSecrets = useCallback(async (accountId: string, secrets: Record<string, string>, config?: Record<string, string>) => {
    await saveSecrets(accountId, secrets);
    readExpiry();
    if (config) {
      ref.current = { ...ref.current, accounts: ref.current.accounts.map((a) => (a.id === accountId ? { ...a, config: { ...a.config, ...config } } : a)) };
      setData(ref.current);
    }
    await refresh([accountId]);
  }, [refresh, readExpiry]);

  const removeAccount = useCallback(async (id: string) => {
    await deleteSecrets(id);
    forgetAccount(id).catch(() => {});
    setData((p) => ({
      ...p,
      accounts: p.accounts.filter((a) => a.id !== id),
      cache: {
        teams: p.cache.teams.filter((t) => t.accountId !== id),
        events: p.cache.events.filter((t) => t.accountId !== id),
        threads: p.cache.threads.filter((t) => t.accountId !== id),
      },
    }));
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
  }, []);

  // ---- rinks ----
  const rateRink = useCallback((key: string, name: string, patch: { scores?: RinkRating['scores']; notes?: string }) => {
    setData((p) => {
      const cur = p.rinkRatings?.[key];
      const next: RinkRating = {
        name, scores: { ...cur?.scores, ...patch.scores }, notes: patch.notes ?? cur?.notes, updatedAt: new Date().toISOString(),
      };
      return { ...p, rinkRatings: { ...p.rinkRatings, [key]: next } };
    });
  }, []);

  // ---- rosters & stats links ----
  const [rosters, setRosters] = useState<Record<string, { members: RosterMember[]; at: number; error?: string }>>({});
  const rosterLoadedAt = useRef<Record<string, number>>({});
  /** Loads a team's roster from its source (kept for 10 minutes unless [force]). */
  const loadRoster = useCallback(async (teamId: string, force = false) => {
    const team = ref.current.cache.teams.find((t) => t.id === teamId);
    const account = team && ref.current.accounts.find((a) => a.id === team.accountId);
    if (!team || !account) return;
    const adapter = adapterFor(account.provider, account.config.mode);
    if (!adapter.fetchRoster) return;
    if (!force && Date.now() - (rosterLoadedAt.current[teamId] ?? 0) < 600_000) return;
    try {
      const members = await adapter.fetchRoster({ account, secrets: await loadSecrets(account.id) }, team);
      rosterLoadedAt.current[teamId] = Date.now();
      setRosters((r) => ({ ...r, [teamId]: { members, at: Date.now() } }));
    } catch (e: any) {
      setRosters((r) => ({ ...r, [teamId]: { members: r[teamId]?.members ?? [], at: Date.now(), error: String(e?.message ?? e) } }));
    }
  }, []);
  const canLoadRoster = useCallback((teamId: string) => {
    const team = ref.current.cache.teams.find((t) => t.id === teamId);
    const account = team && ref.current.accounts.find((a) => a.id === team.accountId);
    return !!account && !!adapterFor(account.provider, account.config.mode).fetchRoster;
  }, []);
  const setStatsLinks = useCallback((teamId: string, links: StatsLink[]) => {
    setData((p) => ({ ...p, statsLinks: { ...p.statsLinks, [teamId]: links } }));
  }, []);
  const setPlayerStats = useCallback((key: string, url: string | undefined) => {
    setData((p) => {
      const next = { ...p.playerStats };
      if (url) next[key] = url; else delete next[key];
      return { ...p, playerStats: next };
    });
  }, []);

  const setTeamStats = useCallback((teamId: string, stats: TeamStats | undefined) => {
    setData((p) => {
      const next = { ...p.teamStats };
      if (stats) next[teamId] = stats; else delete next[teamId];
      return { ...p, teamStats: next };
    });
  }, []);

  // ---- kids & teams ----
  const addKid = useCallback((name: string) => {
    setData((p) => ({ ...p, kids: [...p.kids, { id: uid('k'), name, color: KID_COLORS[p.kids.length % KID_COLORS.length] }] }));
  }, []);
  const updateKid = useCallback((id: string, patch: Partial<Kid>) => {
    setData((p) => ({ ...p, kids: p.kids.map((k) => (k.id === id ? { ...k, ...patch } : k)) }));
  }, []);
  const removeKid = useCallback((id: string) => {
    setData((p) => ({
      ...p,
      kids: p.kids.filter((k) => k.id !== id),
      teamKids: Object.fromEntries(Object.entries(p.teamKids).map(([t, ks]) => [t, ks.filter((k) => k !== id)])),
    }));
    setFilter((f) => ({ ...f, kidIds: f.kidIds.filter((k) => k !== id) }));
  }, []);
  const toggleTeamKid = useCallback((teamId: string, kidId: string) => {
    setData((p) => {
      const cur = p.teamKids[teamId] ?? [];
      return { ...p, teamKids: { ...p.teamKids, [teamId]: cur.includes(kidId) ? cur.filter((k) => k !== kidId) : [...cur, kidId] } };
    });
  }, []);
  const toggleTeamShown = useCallback((teamId: string) => {
    setData((p) => ({ ...p, shownTeams: p.shownTeams.includes(teamId) ? p.shownTeams.filter((t) => t !== teamId) : [...p.shownTeams, teamId] }));
  }, []);
  const toggleTeamHidden = useCallback((teamId: string) => {
    setData((p) => ({ ...p, hiddenTeams: p.hiddenTeams.includes(teamId) ? p.hiddenTeams.filter((t) => t !== teamId) : [...p.hiddenTeams, teamId] }));
  }, []);

  // ---- chat ----
  const threadById = useCallback(
    (id: string) => ref.current.cache.threads.find((t) => t.id === id) ?? gcRef.current.find((t) => t.id === id),
    [],
  );

  const linkGcConversation = useCallback((conversation: string, teamId: string | null) => {
    setData((p) => {
      const gcLinks = { ...(p.gcLinks ?? {}) };
      if (teamId) gcLinks[conversation] = teamId; else delete gcLinks[conversation];
      return { ...p, gcLinks };
    });
  }, []);

  const loadMessages = useCallback(async (threadId: string) => {
    const thread = threadById(threadId);
    if (!thread) return;
    if (thread.accountId === GC_ACCOUNT || thread.accountId === TS_ACCOUNT) { reloadGc(); return; }
    const acct = ref.current.accounts.find((a) => a.id === thread.accountId);
    const adapter = adapterFor(acct?.provider ?? 'ics', acct?.config.mode);
    const ctx = await ctxFor(thread.accountId);
    if (!ctx || !adapter.fetchMessages) return;
    const list = await adapter.fetchMessages(ctx, thread);
    setMessages((m) => ({ ...m, [threadId]: list }));
  }, [ctxFor, threadById, reloadGc]);

  /**
   * Loads every provider chat not loaded yet, so search can see inside them. Doesn't mark anything
   * read. Runs at most once every 5 minutes.
   */
  const searchLoadedAt = useRef(0);
  const loadAllForSearch = useCallback(async () => {
    if (Date.now() - searchLoadedAt.current < 5 * 60000) return;
    searchLoadedAt.current = Date.now();
    for (const thread of ref.current.cache.threads) {
      const acct = ref.current.accounts.find((a) => a.id === thread.accountId);
      const adapter = adapterFor(acct?.provider ?? 'ics', acct?.config.mode);
      if (!adapter.fetchMessages) continue;
      const ctx = await ctxFor(thread.accountId);
      if (!ctx) continue;
      try {
        const list = await adapter.fetchMessages(ctx, thread, { markRead: false });
        setMessages((m) => (m[thread.id] ? m : { ...m, [thread.id]: list }));
      } catch { /* offline or signed out: search what we have */ }
    }
  }, [ctxFor]);

  const markRead = useCallback((threadId: string) => {
    setData((p) => ({ ...p, readAt: { ...p.readAt, [threadId]: new Date().toISOString() } }));
  }, []);

  const sendMessage = useCallback(async (threadId: string, text: string) => {
    const thread = threadById(threadId);
    if (!thread) return;
    const temp: ChatMessage = { id: uid('tmp'), threadId, author: 'You', text, sentAt: new Date().toISOString(), mine: true, pending: true };
    if (thread.accountId === GC_ACCOUNT) {
      // Reply through GameChanger's own notification Reply action.
      setMessages((m) => ({ ...m, [threadId]: [...(m[threadId] ?? []), temp] }));
      try {
        await NotificationCapture.reply(thread.remoteId, text);
        setMessages((m) => ({ ...m, [threadId]: (m[threadId] ?? []).filter((x) => x.id !== temp.id) }));
        setData((p) => ({ ...p, readAt: { ...p.readAt, [threadId]: new Date().toISOString() } }));
        reloadGc();
      } catch {
        setMessages((m) => ({ ...m, [threadId]: (m[threadId] ?? []).map((x) => (x.id === temp.id ? { ...x, pending: false, failed: true } : x)) }));
      }
      return;
    }
    const account = ref.current.accounts.find((a) => a.id === thread.accountId);
    const adapter = adapterFor(account?.provider ?? 'ics', account?.config.mode);
    const ctx = await ctxFor(thread.accountId);
    if (!ctx || !adapter.sendMessage) return;
    setMessages((m) => ({ ...m, [threadId]: [...(m[threadId] ?? []), temp] }));
    try {
      const sent = await adapter.sendMessage(ctx, thread, text);
      setMessages((m) => ({ ...m, [threadId]: (m[threadId] ?? []).map((x) => (x.id === temp.id ? sent : x)) }));
      setData((p) => ({
        ...p,
        readAt: { ...p.readAt, [threadId]: sent.sentAt },
        cache: { ...p.cache, threads: p.cache.threads.map((t) => (t.id === threadId ? { ...t, lastMessage: sent, updatedAt: sent.sentAt } : t)) },
      }));
    } catch {
      setMessages((m) => ({ ...m, [threadId]: (m[threadId] ?? []).map((x) => (x.id === temp.id ? { ...x, pending: false, failed: true } : x)) }));
    }
  }, [ctxFor, threadById, reloadGc]);

  /**
   * Old-season / inactive teams: nothing on the schedule (2 weeks back to 3 months ahead) and no
   * messages in the last 3 months. Hidden automatically, and they come back on their own as soon as
   * a schedule or message shows up. Demo teams are always active.
   */
  const inactiveTeams = useMemo(() => {
    const active = new Set(data.cache.events.map((e) => e.teamId));
    const cutoff = new Date(Date.now() - INACTIVE_DAYS * 86400000).toISOString();
    for (const t of [...data.cache.threads, ...noteThreads]) if (t.updatedAt >= cutoff) active.add(t.teamId);
    const demo = new Set(data.accounts.filter((a) => a.provider === 'demo').map((a) => a.id));
    const failed = new Set(Object.keys(errors));
    return new Set(data.cache.teams
      .filter((t) => !active.has(t.id) && !demo.has(t.accountId) && !failed.has(t.accountId))
      .map((t) => t.id));
  }, [data.accounts, data.cache.events, data.cache.teams, data.cache.threads, noteThreads, errors]);

  const isTeamVisible = useCallback((teamId: string) =>
    !data.hiddenTeams.includes(teamId) && (!inactiveTeams.has(teamId) || (data.shownTeams ?? []).includes(teamId)),
  [data.hiddenTeams, data.shownTeams, inactiveTeams]);

  /** Teams where you can start a new conversation (TeamSnap Message board topics). */
  const composeTeams = useMemo(() => data.cache.teams.filter((t) => {
    const a = data.accounts.find((x) => x.id === t.accountId);
    return !!a && !!adapterFor(a.provider, a.config.mode).createThread && !!t.meta?.memberId && isTeamVisible(t.id);
  }), [data.accounts, data.cache.teams, isTeamVisible]);

  const createThread = useCallback(async (teamId: string, title: string, text: string) => {
    const team = ref.current.cache.teams.find((t) => t.id === teamId);
    const account = ref.current.accounts.find((a) => a.id === team?.accountId);
    if (!team || !account) throw new Error('Team not found.');
    const adapter = adapterFor(account.provider, account.config.mode);
    if (!adapter.createThread) throw new Error("This team's app doesn't support new posts.");
    const thread = await adapter.createThread({ account, secrets: await loadSecrets(account.id) }, team, title, text);
    ref.current = { ...ref.current, cache: { ...ref.current.cache, threads: [thread, ...ref.current.cache.threads] } };
    setData((p) => ({
      ...p,
      readAt: { ...p.readAt, [thread.id]: thread.updatedAt },
      cache: { ...p.cache, threads: [thread, ...p.cache.threads.filter((t) => t.id !== thread.id)] },
    }));
    if (thread.lastMessage) setMessages((m) => ({ ...m, [thread.id]: [thread.lastMessage!] }));
    return thread.id;
  }, []);

  // ---- RSVP ----
  const setRsvp = useCallback(async (eventId: string, status: Rsvp) => {
    const ev = ref.current.cache.events.find((e) => e.id === eventId);
    if (!ev) return;
    const account = ref.current.accounts.find((a) => a.id === ev.accountId);
    const adapter = adapterFor(account?.provider ?? 'ics', account?.config.mode);
    const ctx = await ctxFor(ev.accountId);
    if (!ctx || !adapter.setRsvp) return;
    const prevStatus = ev.rsvp;
    const apply = (s: Rsvp | undefined) => setData((p) => ({
      ...p, cache: { ...p.cache, events: p.cache.events.map((e) => (e.id === eventId ? { ...e, rsvp: s } : e)) },
    }));
    apply(status);
    try {
      await adapter.setRsvp(ctx, ev, ref.current.cache.teams.find((t) => t.id === ev.teamId), status);
    } catch (e) {
      apply(prevStatus);
      throw e;
    }
  }, [ctxFor]);

  // ---- sharing: rink ratings for everyone, family with a co-parent ----
  const auth = useAuth();
  const userId = auth.session?.user.id;
  const rinkShare = useRinkShare(data.rinkRatings ?? {}, userId, ready);
  const localFamily = useMemo<LocalFamily>(() => ({
    kids: data.kids, teamKids: data.teamKids, statsLinks: data.statsLinks ?? {}, teamStats: data.teamStats ?? {}, hiddenTeams: data.hiddenTeams,
  }), [data.kids, data.teamKids, data.statsLinks, data.teamStats, data.hiddenTeams]);
  const applyLocalFamily = useCallback((next: LocalFamily) => {
    setData((p) => ({ ...p, kids: next.kids, teamKids: next.teamKids, statsLinks: next.statsLinks, teamStats: next.teamStats, hiddenTeams: next.hiddenTeams }));
  }, []);
  const family = useFamily({ userId, ready, local: localFamily, teams: data.cache.teams, accounts: data.accounts, applyLocal: applyLocalFamily });

  // ---- derived views ----
  const teamById = useMemo(() => new Map(data.cache.teams.map((t) => [t.id, t])), [data.cache.teams]);
  const kidById = useMemo(() => new Map(data.kids.map((k) => [k.id, k])), [data.kids]);
  const kidsForTeam = useCallback(
    (teamId: string) => (data.teamKids[teamId] ?? []).map((k) => kidById.get(k)).filter(Boolean) as Kid[],
    [data.teamKids, kidById],
  );

  const passes = useCallback((teamId: string, source: ProviderId) => {
    if (!isTeamVisible(teamId)) return false;
    if (filter.sources.length && !filter.sources.includes(source)) return false;
    if (filter.kidIds.length && !(data.teamKids[teamId] ?? []).some((k) => filter.kidIds.includes(k))) return false;
    return true;
  }, [isTeamVisible, data.teamKids, filter]);

  const events = useMemo(
    () => data.cache.events.filter((e) => passes(e.teamId, e.provider)).sort((a, b) => a.start.localeCompare(b.start)),
    [data.cache.events, passes],
  );

  // Carpool board: the server needs to know which teams this parent has to show their boards.
  const boardTeams = useMemo(() => data.cache.teams
    .filter((t) => isTeamVisible(t.id))
    .map((t) => ({ teamId: t.id, key: teamShareKey(t, data.accounts), name: t.name }))
    .filter((t): t is { teamId: string; key: string; name: string } => !!t.key), [data.cache.teams, data.accounts, isTeamVisible]);
  const teamKeyOf = useCallback((teamId: string) => boardTeams.find((t) => t.teamId === teamId)?.key, [boardTeams]);
  const linkedTeams = useRef('');
  const [boardReady, setBoardReady] = useState(false);
  useEffect(() => {
    if (!userId || !boardTeams.length) return;
    const sig = userId + boardTeams.map((t) => t.key).join('|');
    if (sig === linkedTeams.current) return;
    let live = true;
    linkTeams(boardTeams.map((t) => ({ key: t.key, name: t.name })))
      .then(() => { linkedTeams.current = sig; if (live) setBoardReady(true); })
      .catch(() => {});
    return () => { live = false; };
  }, [userId, boardTeams]);

  // Phone calendar (when turned on): the visible schedule, one calendar per kid.
  // Every visible team, whatever the kid filter on screen.
  const calEvents = useMemo(() => data.cache.events.filter((e) => isTeamVisible(e.teamId)), [data.cache.events, isTeamVisible]);
  const syncCalendar = useCallback(() => {
    syncPhoneCalendar(calEvents, data.kids, (e) => kidsForTeam(e.teamId), (e) => teamById.get(e.teamId)?.name).catch(() => {});
  }, [calEvents, data.kids, kidsForTeam, teamById]);
  const syncedCal = useRef('');
  useEffect(() => {
    if (!ready) return;
    const sig = JSON.stringify([calEvents.map((e) => [e.id, e.start, e.end, e.location, e.title, e.teamId, e.notes]), data.kids, data.teamKids]);
    if (sig === syncedCal.current) return;
    const t = setTimeout(() => { syncedCal.current = sig; syncCalendar(); }, 3000);
    return () => clearTimeout(t);
  }, [ready, calEvents, data.kids, data.teamKids, syncCalendar]);

  const gear = useGear(family.family?.id);

  // Leave-by reminders for the next week (when turned on), redone when the schedule or settings change.
  const leave = useLeaveBy(calEvents);
  const { leavePrefs, leavePlanFor, leaveLoaded } = leave;
  const carpoolMap = family.carpool;
  const leaveSig = useRef('');
  useEffect(() => {
    if (!ready || !leaveLoaded) return;
    const list = leavePrefs.on ? remindable(calEvents, new Date()) : [];
    const driverOf = (e: SportEvent) => carpoolMap[eventShareKey(e) ?? e.id];
    const sig = JSON.stringify([leavePrefs.on, leavePrefs.remindBefore, list.map((e) => [e.id, e.title, e.location, leavePlanFor(e)?.leaveAt.getTime(), driverOf(e)])]);
    if (sig === leaveSig.current) return;
    const t = setTimeout(() => {
      leaveSig.current = sig;
      (async () => {
        if (list.length && !(await notificationsAllowed(false))) return;
        const wifi = new Map<string, LeaveReminder['wifi']>();
        const out: LeaveReminder[] = [];
        for (const e of list) {
          const plan = leavePlanFor(e);
          if (!plan) continue;
          const k = rinkKey(e.location);
          if (userId && k && !wifi.has(k)) {
            const top = await loadRinkWifi(k).then((w) => w[0], () => undefined);
            wifi.set(k, top ? { network: top.network, password: top.password } : undefined);
          }
          out.push({
            event: e, plan, remindAt: new Date(plan.leaveAt.getTime() - leavePrefs.remindBefore * 60000),
            who: kidsForTeam(e.teamId).map((x) => x.name).join(' & '), driver: driverOf(e), wifi: k ? wifi.get(k) : undefined,
          });
        }
        await scheduleLeaveReminders(out);
      })().catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [ready, leaveLoaded, leavePrefs, leavePlanFor, calEvents, carpoolMap, kidsForTeam, userId]);

  // Home-screen widget: the next few events, redrawn when they (or leave-by, or drivers) change.
  const widgetSig = useRef('');
  useEffect(() => {
    if (!ready || !leaveLoaded) return;
    const now = Date.now();
    const items: WidgetItem[] = calEvents
      .filter((e) => e.rsvp !== 'no' && new Date(e.start).getTime() > now - 30 * 60000)
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(0, 5)
      .map((e) => ({
        id: e.id, start: e.start, title: e.title, team: teamById.get(e.teamId)?.name,
        kids: kidsForTeam(e.teamId).map((k) => k.name).join(' & ') || undefined,
        where: e.location ? rinkName(e.location) : undefined,
        leaveBy: e.allDay ? undefined : leavePlanFor(e)?.leaveAt.toISOString(),
        driver: carpoolMap[eventShareKey(e) ?? e.id],
      }));
    const sig = JSON.stringify(items);
    if (sig === widgetSig.current) return;
    const t = setTimeout(() => { widgetSig.current = sig; updateWidget(items).catch(() => {}); }, 2000);
    return () => clearTimeout(t);
  }, [ready, leaveLoaded, calEvents, teamById, kidsForTeam, leavePlanFor, carpoolMap]);

  const unreadFor = useCallback((t: ChatThread) => {
    const read = data.readAt[t.id];
    if (read && t.lastMessage && read >= t.lastMessage.sentAt) return 0;
    return t.unread;
  }, [data.readAt]);

  const threads = useMemo(
    () => [...data.cache.threads, ...noteThreads].filter((t) => passes(t.teamId, t.provider)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [data.cache.threads, noteThreads, passes],
  );

  /** Provider messages plus GameChanger captured messages (with any failed/pending replies kept on top). */
  const allMessages = useMemo(() => {
    const out = { ...messages };
    for (const t of gcThreads) {
      out[t.id] = [...toChatMessages(gc.messages, t.remoteId), ...(messages[t.id] ?? [])];
    }
    for (const t of tsThreads) out[t.id] = tsMessages(gc.messages, t.remoteId);
    return out;
  }, [messages, gcThreads, tsThreads, gc.messages]);

  /**
   * Teams whose chat lives in their own app — shown as "open in app" rows on the Chats tab.
   * TeamSnap teams always get one: Messages and the Message board work in Benched Parents,
   * but TeamSnap's real-time Team Chat isn't in their public API.
   */
  const teamsWithoutChat = useMemo(() => {
    const withChat = new Set([...data.cache.threads, ...gcThreads].map((t) => t.teamId));
    const demoAccounts = new Set(data.accounts.filter((a) => a.provider === 'demo').map((a) => a.id));
    return data.cache.teams.filter((t) =>
      passes(t.id, t.provider) && EXTERNAL_URL[t.provider] && !demoAccounts.has(t.accountId) &&
      (!withChat.has(t.id) || t.provider === 'teamsnap'));
  }, [data.accounts, data.cache.teams, data.cache.threads, gcThreads, passes]);

  return {
    ready, refreshing, errors, signedOut, signInUntil, filter, setFilter,
    accounts: data.accounts, kids: data.kids, teams: data.cache.teams, hiddenTeams: data.hiddenTeams,
    shownTeams: data.shownTeams ?? [], inactiveTeams,
    allEvents: data.cache.events, events, threads, teamsWithoutChat, composeTeams, messages: allMessages,
    gcCapture: { supported: gc.supported, enabled: gc.enabled, reload: gc.reload, openSettings: NotificationCapture.openSettings },
    gcLinks: data.gcLinks ?? {}, linkGcConversation, loadAllForSearch,
    teamById, kidById, kidsForTeam, unreadFor, threadById,
    refresh, addAccount, updateSecrets, removeAccount, addKid, updateKid, removeKid, toggleTeamKid, toggleTeamHidden, toggleTeamShown,
    rinkRatings: data.rinkRatings ?? {}, rateRink, communityRatings: rinkShare.community, loadCommunityRatings: rinkShare.loadCommunity,
    ...family, syncCalendar, boardTeams, teamKeyOf, boardReady, ...leave, ...gear,
    rosters, loadRoster, canLoadRoster, statsLinks: data.statsLinks ?? {}, playerStats: data.playerStats ?? {}, setStatsLinks, setPlayerStats,
    teamStats: data.teamStats ?? {}, setTeamStats,
    loadMessages, sendMessage, createThread, markRead, setRsvp,
  };
}

type Store = ReturnType<typeof useDataStore>;
const Ctx = createContext<Store | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const store = useDataStore();
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useData(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useData must be used inside DataProvider');
  return s;
}
