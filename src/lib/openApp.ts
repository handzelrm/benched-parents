import { Linking, Platform } from 'react-native';
import { NotificationCapture } from '../../modules/sideline-notifications';
import type { ProviderId } from '../domain/types';
import { EXTERNAL_URL } from '../providers';
import { bestChatFor } from './chatMatch';

const ANDROID_PACKAGE: Partial<Record<ProviderId, string>> = {
  gamechanger: 'com.gc.teammanager',
  teamsnap: 'com.teamsnap.teamsnap',
};

/** Custom URL schemes the iPhone apps register (opens the app's main screen). */
const IOS_SCHEME: Partial<Record<ProviderId, string>> = {
  gamechanger: 'teammanager://',
  teamsnap: 'teamsnap://',
};

/** TeamSnap's in-app link to a message board topic (the one its own notifications use). */
export const teamSnapTopicLink = (topicId: string, title: string) =>
  `teamsnap://forum_topic_detail?topic_id=${encodeURIComponent(topicId)}&title=${encodeURIComponent(title)}`;

/**
 * Opens a team's chat in its own app instead of a webpage.
 * Android, GameChanger: lands in that exact chat when it has had a notification since Benched
 * Parents started; otherwise the app's main screen.
 * Android, TeamSnap: a message board topic opens that topic. A chat opens itself through its
 * latest notification (single-use, so only once per notification); otherwise TeamSnap opens on the
 * team's Messages tab, one tap from the chat. TeamSnap gives other apps no link to one chat.
 * Falls back to the website only when the app isn't installed.
 */
export async function openInApp(
  provider: ProviderId,
  opts: {
    conversation?: string; teamName?: string; teamRemoteId?: string; chatName?: string; webUrl?: string;
    /** A TeamSnap message board topic. */
    topic?: { id: string; title: string };
  } = {},
) {
  const web = opts.webUrl ?? EXTERNAL_URL[provider];
  if (Platform.OS === 'android') {
    const pkg = ANDROID_PACKAGE[provider];
    if (pkg && provider === 'teamsnap') {
      if (opts.topic && NotificationCapture.openTeamSnap(opts.teamRemoteId, [teamSnapTopicLink(opts.topic.id, opts.topic.title)])) return;
      if (!opts.topic) {
        const targets = NotificationCapture.openTargets(pkg);
        const conversation = opts.conversation && targets.includes(opts.conversation) ? opts.conversation
          : opts.teamName ? bestChatFor(opts.teamName, targets) : undefined;
        if (conversation && NotificationCapture.openApp(pkg, conversation, undefined, opts.teamName, opts.chatName) === 'chat') return;
        if (NotificationCapture.openTeamSnap(opts.teamRemoteId)) return;
      }
      const teamLink = opts.teamRemoteId ? `teamsnap://tab?team_id=${encodeURIComponent(opts.teamRemoteId)}` : undefined;
      if (NotificationCapture.openApp(pkg, undefined, teamLink, opts.teamName, opts.chatName) !== 'none') return;
    } else if (pkg) {
      const conversation = opts.conversation
        ?? (opts.teamName ? bestChatFor(opts.teamName, NotificationCapture.openTargets(pkg)) : undefined);
      if (NotificationCapture.openApp(pkg, conversation, undefined, opts.teamName, opts.chatName) !== 'none') return;
    }
  } else if (Platform.OS === 'ios' && IOS_SCHEME[provider]) {
    try { await Linking.openURL(IOS_SCHEME[provider]!); return; } catch { /* app not installed */ }
  }
  if (web) await Linking.openURL(web);
}
