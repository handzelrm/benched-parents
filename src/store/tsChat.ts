import type { CapturedMessage } from '../../modules/sideline-notifications';
import type { ChatMessage, ChatThread, Team } from '../domain/types';

/**
 * TeamSnap Team Chat (and group chats), collected from TeamSnap's chat notifications on this
 * Android phone — TeamSnap's chat isn't in its public API. TeamSnap's notifications have no Reply
 * action, so these chats are read-only here; replies happen in TeamSnap.
 * Conversation keys are "<team name>\u001F<chat name>", set by the native listener.
 */

export const TS_ACCOUNT = 'ts-notifications';
export const TS_PKG = 'com.teamsnap.teamsnap';
const SEP = '\u001F';

export const tsThreadId = (conversation: string) => `tsn:${conversation}`;

export function splitConversation(conversation: string): { team: string; chat: string } {
  const i = conversation.indexOf(SEP);
  return i < 0 ? { team: '', chat: conversation } : { team: conversation.slice(0, i), chat: conversation.slice(i + 1) };
}

/**
 * When a second message arrives before the first is read, TeamSnap replaces its notification's text
 * with a count ("3 unread messages") and the messages themselves never reach the phone's
 * notifications. Returns that count, or undefined for a real message.
 */
export function unreadCount(text: string): number | undefined {
  const m = text.trim().match(/^(\d+)\s+(?:unread|new)\s+messages?$/i);
  return m ? Number(m[1]) : undefined;
}

export const missedText = (n: number) => `${n} message${n === 1 ? '' : 's'} to read in TeamSnap`;

export function tsMessages(list: CapturedMessage[], conversation: string): ChatMessage[] {
  const id = tsThreadId(conversation);
  const sorted = list
    .filter((m) => m.pkg === TS_PKG && m.conversation === conversation)
    .sort((a, b) => a.postedAt - b.postedAt);
  const out: ChatMessage[] = [];
  for (const m of sorted) {
    const missed = m.mine || m.image ? undefined : unreadCount(m.text);
    const msg: ChatMessage = {
      id: m.id, threadId: id, author: m.sender, text: missed ? missedText(missed) : m.text,
      sentAt: new Date(m.postedAt).toISOString(), mine: m.mine, image: m.image, missed,
    };
    // A count followed by a bigger count is the same unread pile growing: keep only the latest.
    const prev = out[out.length - 1];
    if (missed && prev?.missed) out[out.length - 1] = msg; else out.push(msg);
  }
  return out;
}

export function buildTsThreads(list: CapturedMessage[], teams: Team[], readAt: Record<string, string>): ChatThread[] {
  const convs = new Set(list.filter((m) => m.pkg === TS_PKG).map((m) => m.conversation));
  const out: ChatThread[] = [];
  for (const conversation of convs) {
    const { team: teamName, chat } = splitConversation(conversation);
    const team = teams.find((t) => t.provider === 'teamsnap' && t.name.trim().toLowerCase() === teamName.trim().toLowerCase());
    if (!team) continue; // a team not connected to Benched Parents (or hidden by TeamSnap's name changing)
    const msgs = tsMessages(list, conversation);
    const last = msgs[msgs.length - 1];
    const id = tsThreadId(conversation);
    const read = readAt[id] ?? '';
    out.push({
      id, accountId: TS_ACCOUNT, teamId: team.id, provider: 'teamsnap', remoteId: conversation,
      title: `${team.name} · ${chat}`, lastMessage: last, updatedAt: last?.sentAt ?? new Date(0).toISOString(),
      unread: msgs.filter((m) => !m.mine && m.sentAt > read).length,
      canSend: false,
      readOnlyNote: 'These messages come from TeamSnap notifications on this phone, starting when Benched Parents began collecting them. Reply in TeamSnap.',
      externalUrl: 'https://go.teamsnap.com',
    });
  }
  return out;
}
