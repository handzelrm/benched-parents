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

/**
 * Opens a team's chat in its own app instead of a webpage.
 * Android: lands in that exact chat when it has had a notification since Benched Parents started
 * (GameChanger: by conversation; TeamSnap: the chat whose name matches the team). TeamSnap's
 * notification actions are single-use, so after one is used a TeamSnap link opens that team's
 * page instead. Otherwise the app's main screen. Falls back to the website only when the app isn't installed.
 */
export async function openInApp(
  provider: ProviderId,
  opts: { conversation?: string; teamName?: string; teamRemoteId?: string; chatName?: string; webUrl?: string } = {},
) {
  const web = opts.webUrl ?? EXTERNAL_URL[provider];
  if (Platform.OS === 'android') {
    const pkg = ANDROID_PACKAGE[provider];
    if (pkg) {
      const conversation = opts.conversation
        ?? (opts.teamName ? bestChatFor(opts.teamName, NotificationCapture.openTargets(pkg)) : undefined);
      // No fresh chat notification → open the team's own page (one tap from its chat).
      const teamLink = provider === 'teamsnap' && opts.teamRemoteId
        ? `teamsnap://tab?team_id=${encodeURIComponent(opts.teamRemoteId)}` : undefined;
      if (NotificationCapture.openApp(pkg, conversation, teamLink, opts.teamName, opts.chatName) !== 'none') return;
    }
  } else if (Platform.OS === 'ios' && IOS_SCHEME[provider]) {
    try { await Linking.openURL(IOS_SCHEME[provider]!); return; } catch { /* app not installed */ }
  }
  if (web) await Linking.openURL(web);
}
