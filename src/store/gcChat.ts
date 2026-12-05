import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { NotificationCapture, notificationCaptureSupported, type CapturedMessage } from '../../modules/sideline-notifications';
import type { ChatMessage, ChatThread, Team } from '../domain/types';
import { tokens } from '../lib/kidGuess';

/**
 * GameChanger team chat, captured from GameChanger's notifications on this Android phone
 * (GameChanger has no public API). One thread per GameChanger conversation, matched to a
 * connected GameChanger team by name, or to the team the user picked for it.
 */

export const GC_ACCOUNT = 'gc-notifications';
export const gcThreadId = (conversation: string) => `gcn:${conversation}`;
const unmatchedTeamId = (conversation: string) => `gcn-team:${conversation}`;

/** Best GameChanger team for a conversation name, or undefined when nothing is a clear match. */
export function matchTeam(conversation: string, teams: Team[]): Team | undefined {
  const gc = teams.filter((t) => t.provider === 'gamechanger');
  const c = conversation.toLowerCase().trim();
  const exact = gc.find((t) => t.name.toLowerCase().trim() === c);
  if (exact) return exact;
  const contains = gc.filter((t) => c.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(c));
  if (contains.length === 1) return contains[0];
  const mine = tokens(conversation);
  let best: Team | undefined;
  let bestScore = 0;
  let tie = false;
  for (const t of gc) {
    const theirs = new Set(tokens(t.name).map((x) => x.t));
    const s = mine.filter((x) => theirs.has(x.t)).reduce((n, x) => n + x.w, 0);
    if (s > bestScore) { best = t; bestScore = s; tie = false; } else if (s === bestScore && s > 0) tie = true;
  }
  return bestScore >= 2 && !tie ? best : undefined;
}

/** Drops the notification's echo of a reply we already recorded ourselves. */
function dedupe(list: CapturedMessage[]): CapturedMessage[] {
  const ours = list.filter((m) => m.id.startsWith('sideline:'));
  return list.filter((m) => !(m.mine && !m.id.startsWith('sideline:') &&
    ours.some((o) => o.text === m.text && Math.abs(o.postedAt - m.postedAt) < 5 * 60000)));
}

const GC_PKG = 'com.gc.teammanager';

export function toChatMessages(list: CapturedMessage[], conversation: string): ChatMessage[] {
  const id = gcThreadId(conversation);
  return dedupe(list.filter((m) => m.pkg === GC_PKG && m.conversation === conversation))
    .sort((a, b) => a.postedAt - b.postedAt)
    .map((m) => ({ id: m.id, threadId: id, author: m.sender, text: m.text, sentAt: new Date(m.postedAt).toISOString(), mine: m.mine, image: m.image }));
}

export function buildGcThreads(
  list: CapturedMessage[], teams: Team[], linked: Record<string, string>, readAt: Record<string, string>,
): ChatThread[] {
  const byConv = new Map<string, CapturedMessage[]>();
  for (const m of list.filter((x) => x.pkg === GC_PKG)) byConv.set(m.conversation, [...(byConv.get(m.conversation) ?? []), m]);
  return [...byConv.keys()].map((conversation) => {
    const msgs = toChatMessages(list, conversation);
    const last = msgs[msgs.length - 1];
    const id = gcThreadId(conversation);
    const team = teams.find((t) => t.id === linked[conversation]) ?? matchTeam(conversation, teams);
    const read = readAt[id] ?? '';
    const canSend = (byConv.get(conversation) ?? []).some((m) => m.canReply);
    return {
      id, accountId: GC_ACCOUNT, teamId: team?.id ?? unmatchedTeamId(conversation), provider: 'gamechanger',
      remoteId: conversation, title: conversation, lastMessage: last, updatedAt: last?.sentAt ?? new Date(0).toISOString(),
      unread: msgs.filter((m) => !m.mine && m.sentAt > read).length,
      canSend,
      readOnlyNote: canSend ? undefined
        : 'You can reply here after the next GameChanger notification for this chat arrives. Until then, reply in GameChanger.',
      externalUrl: 'https://web.gc.com',
    } satisfies ChatThread;
  });
}

/** Live captured messages + whether notification access is on. Refreshes on new notifications and app focus. */
export function useGcCapture() {
  const [messages, setMessages] = useState<CapturedMessage[]>(() => (notificationCaptureSupported ? NotificationCapture.getMessages() : []));
  const [enabled, setEnabled] = useState(() => notificationCaptureSupported && NotificationCapture.isEnabled());

  const reload = useCallback(() => {
    if (!notificationCaptureSupported) return;
    const on = NotificationCapture.isEnabled();
    setEnabled(on);
    if (on && !NotificationCapture.isConnected()) NotificationCapture.rebind();
    setMessages(NotificationCapture.getMessages());
  }, []);

  useEffect(() => {
    if (!notificationCaptureSupported) return;
    if (NotificationCapture.isEnabled() && !NotificationCapture.isConnected()) NotificationCapture.rebind();
    const sub = NotificationCapture.onMessage(() => reload());
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => { sub?.remove(); app.remove(); };
  }, [reload]);

  return { supported: notificationCaptureSupported, enabled, messages, reload };
}
