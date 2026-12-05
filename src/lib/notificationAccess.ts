import { Alert } from 'react-native';

/**
 * Before sending someone to Android's Notification access setting, say plainly what Benched Parents
 * reads and what it does with it. Google Play requires this "prominent disclosure" up front.
 */
export function askNotificationAccess(openSettings: () => void) {
  Alert.alert(
    'Collect team chats from notifications?',
    'To show GameChanger and TeamSnap team chats here, Benched Parents reads the chat notifications those two apps post on this phone: the team, the sender, the message and any photo.\n\n' +
      'It ignores notifications from every other app. What it collects stays on this phone. It is never sent to Benched Parents or anyone else.\n\n' +
      'Next, Android asks you to allow Notification access for Benched Parents. You can turn it off there at any time.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Continue', onPress: openSettings },
    ],
  );
}
