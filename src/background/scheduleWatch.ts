import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import type { Account, Kid, SportEvent, Team } from '../domain/types';
import { bundle, carpoolNews, seenOf, type CarpoolSeen } from '../lib/carpoolAlerts';
import { loadBoard, type CarpoolPost } from '../lib/carpoolBoard';
import { describeChange, diffSchedule, snapshotOf, type Change, type Snapshot } from '../lib/changes';
import { teamShareKey } from '../lib/familyShare';
import { supabase } from '../lib/supabase';
import { nextWeekStart, rsvpDue, summaryDue, weekKey, weekSummary } from '../lib/digest';
import { addDays, startOfDay } from '../lib/dates';
import { loadSecrets, loadState } from '../lib/storage';
import { adapterFor } from '../providers';

/**
 * Schedule-change alerts. A background task (Android WorkManager / iOS BGTaskScheduler, roughly
 * every 30 minutes when the phone allows) re-fetches every account's schedule and compares it with
 * the last snapshot. Snapshots are kept apart from Benched Parents' main data, and in-app syncs update
 * them too (without alerting), so alerts are only for changes the user hasn't seen in the app.
 */

export const WATCH_TASK = 'sideline-schedule-watch';
export const CHANNEL_ID = 'schedule-changes';
const RSVP_CHANNEL = 'rsvp-reminders';
const WEEKLY_CHANNEL = 'weekly-summary';
const SNAP_KEY = 'sideline:watch:snapshots';
const PREFS_KEY = 'sideline:watch:prefs';
const REMINDED_KEY = 'sideline:watch:rsvpReminded';
const WEEKLY_KEY = 'sideline:watch:weeklySent';
const CARPOOL_CHANNEL = 'carpool';
const CARPOOL_SEEN_KEY = 'sideline:watch:carpoolSeen';

/** Which background alerts are on. Each defaults to on. */
export interface AlertPrefs { enabled: boolean; rsvp: boolean; weekly: boolean; carpool: boolean }
export type AlertKind = keyof AlertPrefs;
/** More changes than this for one team at once → one summary alert instead. */
const SUMMARY_OVER = 3;

type Snapshots = Record<string, Snapshot>; // by account id

interface SavedState {
  accounts: Account[];
  kids: Kid[];
  teamKids: Record<string, string[]>;
  hiddenTeams: string[];
  cache: { teams: Team[]; events: SportEvent[] };
}

async function loadSnaps(): Promise<Snapshots> {
  const v = await AsyncStorage.getItem(SNAP_KEY);
  return v ? JSON.parse(v) : {};
}

/** Snapshot writes run one at a time so concurrent syncs can't overwrite each other's accounts. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/** Called after every successful sync (in the app or in the background) for one account. */
export function recordSchedule(accountId: string, events: SportEvent[]): Promise<Change[]> {
  return serial(() => recordNow(accountId, events));
}

async function recordNow(accountId: string, events: SportEvent[]): Promise<Change[]> {
  const snaps = await loadSnaps();
  const prev = snaps[accountId];
  const next = snapshotOf(events.filter((e) => e.accountId === accountId));
  snaps[accountId] = next;
  await AsyncStorage.setItem(SNAP_KEY, JSON.stringify(snaps));
  return prev ? diffSchedule(prev, next) : []; // first look at an account: nothing to compare
}

export function forgetAccount(accountId: string) {
  return serial(async () => {
    const snaps = await loadSnaps();
    delete snaps[accountId];
    await AsyncStorage.setItem(SNAP_KEY, JSON.stringify(snaps));
  });
}

export async function getAlertPrefs(): Promise<AlertPrefs> {
  const v = await AsyncStorage.getItem(PREFS_KEY);
  const p = v ? JSON.parse(v) : {};
  return { enabled: p.enabled !== false, rsvp: p.rsvp !== false, weekly: p.weekly !== false, carpool: p.carpool !== false };
}

/** Schedule-change alerts on (kept for callers that only know about those). */
export async function alertsEnabled(): Promise<boolean> {
  return (await getAlertPrefs()).enabled;
}

const anyOn = (p: AlertPrefs) => p.enabled || p.rsvp || p.weekly || p.carpool;

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Schedule changes',
    description: 'New, moved, relocated and cancelled games and practices',
    importance: Notifications.AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync(RSVP_CHANNEL, {
    name: 'RSVP reminders',
    description: "Upcoming TeamSnap events you haven't answered",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync(WEEKLY_CHANNEL, {
    name: 'Weekly summary',
    description: "Sunday evening: each kid's games and practices for the week ahead",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync(CARPOOL_CHANNEL, {
    name: 'Carpool board',
    description: 'New ride requests and seat offers on your teams, and answers to your posts',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/**
 * Turns one kind of alert on or off. Turning one on asks for notification permission and registers
 * the background task; returns false if the user declined notifications. The task stays registered
 * while any kind is on.
 */
export async function setAlertPref(kind: AlertKind, on: boolean): Promise<boolean> {
  const prefs = { ...(await getAlertPrefs()), [kind]: on };
  if (on) {
    await ensureChannel();
    const cur = await Notifications.getPermissionsAsync();
    const ok = cur.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!ok) return false;
    await BackgroundTask.registerTaskAsync(WATCH_TASK, { minimumInterval: 30 });
  } else if (!anyOn(prefs) && (await TaskManager.isTaskRegisteredAsync(WATCH_TASK))) {
    await BackgroundTask.unregisterTaskAsync(WATCH_TASK);
  }
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  return true;
}

export const setAlertsEnabled = (on: boolean) => setAlertPref('enabled', on);

/** Re-registers on launch (registration can be lost on app updates) when alerts are on and allowed. */
export async function ensureWatchRegistered() {
  if (Platform.OS === 'web' || !anyOn(await getAlertPrefs())) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await ensureChannel();
  if (!(await TaskManager.isTaskRegisteredAsync(WATCH_TASK))) {
    await BackgroundTask.registerTaskAsync(WATCH_TASK, { minimumInterval: 30 });
  }
}

/** One background pass: fetch, compare, alert. Exported for testing. */
export async function runWatch(now = new Date()): Promise<number> {
  const prefs = await getAlertPrefs();
  if (!anyOn(prefs)) return 0;
  const state = await loadState<SavedState>();
  if (!state) return 0;
  const range = { from: addDays(startOfDay(now), -1), to: addDays(now, 90) };
  const hidden = new Set(state.hiddenTeams ?? []);
  const teams: Team[] = [...state.cache.teams];
  const events: SportEvent[] = [];
  let sent = 0;

  for (const account of state.accounts.filter((a) => a.provider !== 'demo')) {
    try {
      const adapter = adapterFor(account.provider, account.config.mode);
      const ctx = { account, secrets: await loadSecrets(account.id) };
      const fresh = await adapter.fetchTeams(ctx);
      const list = await adapter.fetchEvents(ctx, fresh, range);
      teams.unshift(...fresh);
      events.push(...list);
      const changes = (await recordSchedule(account.id, list)).filter((c) => !hidden.has(c.teamId));
      if (prefs.enabled) sent += await notify(changes, teams, state);
    } catch {
      // Offline or signed out: use what the app last saw; the snapshot is left as it was.
      events.push(...(state.cache.events ?? []).filter((e) => e.accountId === account.id));
    }
  }

  const visible = events.filter((e) => !hidden.has(e.teamId));
  const team = (id: string) => teams.find((t) => t.id === id);
  const kidNames = (teamId: string) =>
    (state.teamKids[teamId] ?? []).map((k) => state.kids.find((x) => x.id === k)?.name).filter(Boolean).join(' & ');
  if (prefs.rsvp) sent += await remindRsvps(visible, (e) => [kidNames(e.teamId), team(e.teamId)?.name].filter(Boolean).join(' · '), now);
  if (prefs.weekly) sent += await sendWeekly(visible, (e) => kidNames(e.teamId) || team(e.teamId)?.name || 'Other', now);
  if (prefs.carpool) {
    const boards = new Map<string, string>();
    for (const t of state.cache.teams) {
      const key = !hidden.has(t.id) ? teamShareKey(t, state.accounts) : undefined;
      if (key) boards.set(key, t.name);
    }
    sent += await checkCarpool(boards).catch(() => 0);
  }
  return sent;
}

const androidChannel = (channelId: string) => (Platform.OS === 'android' ? { channelId } : null);

/** One reminder per unanswered event, grouped per kid and team when there are several. */
async function remindRsvps(events: SportEvent[], who: (e: SportEvent) => string, now: Date): Promise<number> {
  const raw = await AsyncStorage.getItem(REMINDED_KEY);
  const reminded = new Set<string>(raw ? JSON.parse(raw) : []);
  const due = rsvpDue(events, reminded, now);
  if (!due.length) return 0;
  const groups = new Map<string, SportEvent[]>();
  for (const e of due) groups.set(who(e), [...(groups.get(who(e)) ?? []), e]);
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  let sent = 0;
  for (const [w, list] of groups) {
    const one = list.length === 1;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: one ? `RSVP needed · ${w}` : `${w}: ${list.length} events need an RSVP`,
        body: list.map((e) => `${e.title} · ${when(e.start)}`).join('\n'),
        data: { url: one ? `/event/${encodeURIComponent(list[0].id)}` : '/schedule' },
      },
      trigger: androidChannel(RSVP_CHANNEL),
    });
    sent++;
  }
  // Remember what was reminded; forget events that are over so the list stays small.
  const keep = new Set(events.filter((e) => new Date(e.start) > now).map((e) => e.id));
  const next = [...reminded, ...due.map((e) => e.id)].filter((id) => keep.has(id));
  await AsyncStorage.setItem(REMINDED_KEY, JSON.stringify(next));
  return sent;
}

/** Things the carpool board in the app has shown, so background checks don't alert on them again. */
export async function markCarpoolSeen(posts: CarpoolPost[]): Promise<void> {
  const raw = await AsyncStorage.getItem(CARPOOL_SEEN_KEY);
  const prev: CarpoolSeen = raw ? JSON.parse(raw) : { posts: [], replies: [] };
  const add = seenOf(posts);
  const merged = {
    posts: [...new Set([...prev.posts, ...add.posts])].slice(-1000),
    replies: [...new Set([...prev.replies, ...add.replies])].slice(-2000),
  };
  await AsyncStorage.setItem(CARPOOL_SEEN_KEY, JSON.stringify(merged));
}

/** New requests and offers on these teams' boards, and answers to your posts. */
async function checkCarpool(boards: Map<string, string>): Promise<number> {
  if (!supabase || !boards.size) return 0;
  const me = (await supabase.auth.getSession()).data.session?.user.id;
  if (!me) return 0;
  const posts = await loadBoard([...boards.keys()]);
  const raw = await AsyncStorage.getItem(CARPOOL_SEEN_KEY);
  const alerts = bundle(carpoolNews(posts, me, raw ? JSON.parse(raw) : undefined, (k) => boards.get(k)));
  for (const a of alerts) {
    await Notifications.scheduleNotificationAsync({
      content: { title: a.title, body: a.body, data: { url: a.url } },
      trigger: androidChannel(CARPOOL_CHANNEL),
    });
  }
  await AsyncStorage.setItem(CARPOOL_SEEN_KEY, JSON.stringify(seenOf(posts)));
  return alerts.length;
}

/** Sunday evening: next week, per kid. Sent once per week. */
async function sendWeekly(events: SportEvent[], who: (e: SportEvent) => string, now: Date): Promise<number> {
  const last = (await AsyncStorage.getItem(WEEKLY_KEY)) ?? undefined;
  if (!summaryDue(now, last)) return 0;
  const monday = nextWeekStart(now);
  const { title, body } = weekSummary(events, who, monday);
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { url: '/schedule' } },
    trigger: androidChannel(WEEKLY_CHANNEL),
  });
  await AsyncStorage.setItem(WEEKLY_KEY, weekKey(monday));
  return 1;
}

async function notify(changes: Change[], teams: Team[], state: SavedState): Promise<number> {
  const byTeam = new Map<string, Change[]>();
  for (const c of changes) byTeam.set(c.teamId, [...(byTeam.get(c.teamId) ?? []), c]);
  let sent = 0;
  for (const [teamId, list] of byTeam) {
    const team = teams.find((t) => t.id === teamId);
    const kids = (state.teamKids[teamId] ?? []).map((k) => state.kids.find((x) => x.id === k)?.name).filter(Boolean);
    const who = [kids.join(' & '), team?.name ?? 'Your team'].filter(Boolean).join(' · ');
    if (list.length > SUMMARY_OVER) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${who}: ${list.length} schedule changes`,
          body: 'Open Benched Parents to see the updated schedule.',
          data: { url: '/schedule' },
        },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      });
      sent++;
      continue;
    }
    for (const c of list) {
      const { title, body } = describeChange(c, who);
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { url: c.kind === 'cancelled' ? '/schedule' : `/event/${encodeURIComponent(c.eventId)}` } },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      });
      sent++;
    }
  }
  return sent;
}

// Must be defined at module scope so the headless background run can find it.
if (Platform.OS !== 'web') {
  TaskManager.defineTask(WATCH_TASK, async () => {
    try {
      await runWatch();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}
