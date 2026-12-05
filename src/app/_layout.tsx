import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Linking, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ensureWatchRegistered } from '../background/scheduleWatch';
import { importRouteFor, isIncomingFile } from '../lib/statsInbox';
import { LockScreen } from '../components/LockScreen';
import { AuthProvider, useAuth } from '../store/AuthContext';
import { DataProvider } from '../store/DataContext';
import { C } from '../theme';

if (Platform.OS !== 'web') {
  // Show schedule alerts even while Benched Parents is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/** Opens the screen a tapped schedule alert points at (also when the tap launched the app). */
const useLastResponse = Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;

function useAlertTaps() {
  const last = useLastResponse();
  useEffect(() => {
    const url = last?.notification.request.content.data?.url;
    if (typeof url !== 'string' || !url.startsWith('/')) return;
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    setTimeout(() => router.push(url as never), 0);
  }, [last]);
  useEffect(() => { ensureWatchRegistered().catch(() => {}); }, []);
}

/**
 * A stats file that launched Benched Parents from cold. The router doesn't always route the launch link on
 * a cold start, so check it here too (importRouteFor skips a file the router already opened).
 */
function useLaunchFile() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    Linking.getInitialURL().then((url) => {
      const route = url && isIncomingFile(url) ? importRouteFor(url) : undefined;
      if (route) setTimeout(() => router.push(route as never), 300);
    }).catch(() => {});
  }, []);
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DataProvider>
          <StatusBar style="dark" />
          <AppStack />
          <LockScreen />
        </DataProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/**
 * With accounts set up, everything but the account screens needs a sign-in. Until the saved
 * sign-in has been read (a moment at start-up), the app screens stay mounted under a blank cover
 * so a link that opened the app isn't lost.
 */
function AppStack() {
  const auth = useAuth();
  useAlertTaps();
  useLaunchFile();
  const inApp = !auth.enabled || auth.signedIn || !auth.ready;
  // Signed in with Google for the first time: pick a username before the app opens.
  const pickName = inApp && auth.enabled && auth.signedIn && auth.needsUsername;
  return (
    <>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.card },
            headerTintColor: C.accent,
            headerTitleStyle: { color: C.text, fontWeight: '700' },
            contentStyle: { backgroundColor: C.bg },
            headerBackButtonDisplayMode: 'minimal',
          }}
        >
          <Stack.Protected guard={inApp && !pickName}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
          <Stack.Screen name="event/[id]" options={{ title: 'Event' }} />
          <Stack.Screen name="rink/[key]" options={{ title: 'Rink' }} />
          <Stack.Screen name="team/[id]" options={{ title: 'Team' }} />
          <Stack.Screen name="import-stats" options={{ title: 'Import stats' }} />
          <Stack.Screen name="connect/[provider]" options={{ title: 'Connect', presentation: 'modal' }} />
          <Stack.Screen name="oauth" options={{ title: 'TeamSnap' }} />
          <Stack.Screen name="carpool/index" options={{ title: 'Carpool' }} />
          <Stack.Screen name="family-profile" options={{ title: 'Family profile' }} />
          <Stack.Screen name="signups" options={{ title: "Who's bringing what" }} />
          <Stack.Screen name="carpool/new" options={{ title: 'Carpool post', presentation: 'modal' }} />
          <Stack.Screen name="compose" options={{ title: 'New message board post', presentation: 'modal' }} />
          <Stack.Screen name="reset-password" options={{ title: 'Password' }} />
          </Stack.Protected>
          <Stack.Protected guard={pickName}>
            <Stack.Screen name="choose-username" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={!inApp}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="sign-up" options={{ title: '' }} />
            <Stack.Screen name="forgot-password" options={{ title: '' }} />
          </Stack.Protected>
          <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
        </Stack>
      {!auth.ready && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg }} />}
    </>
  );
}
