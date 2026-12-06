import { Platform } from 'react-native';

/**
 * Google sign-in with Android's own account picker, which names the app ("Benched Parents")
 * instead of the Supabase web address the browser sign-in shows. Google hands back an ID token
 * for the web OAuth client, and Supabase signs in with it. The web client ID is public.
 * Elsewhere (iPhone, or a build without the ID) the browser sign-in is used instead.
 */
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

export const nativeGoogleAvailable = () => Platform.OS === 'android' && !!WEB_CLIENT_ID;

/** Thrown when this phone can't use the native picker (no Google Play services): use the browser. */
export class NativeGoogleUnavailable extends Error {}

/** Shows the account picker. Resolves the ID token, or null if the parent backed out. */
export async function googleIdToken(): Promise<string | null> {
  // Loaded here so tests and non-Android builds never touch the native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { GoogleSignin, isErrorWithCode, statusCodes } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  } catch {
    throw new NativeGoogleUnavailable();
  }
  // Forget the last account so the picker always shows, as "Continue with Google" did before.
  await GoogleSignin.signOut().catch(() => undefined);
  try {
    const r = await GoogleSignin.signIn();
    if (r.type !== 'success') return null;
    if (!r.data.idToken) throw new Error('Google sign-in did not finish. Try again.');
    return r.data.idToken;
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (e.code === statusCodes.IN_PROGRESS) throw new Error('Google sign-in is already open.');
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new NativeGoogleUnavailable();
      // 10 = DEVELOPER_ERROR: this build's signing key isn't registered with Google Cloud.
      if (String(e.code) === '10') throw new Error("Google sign-in isn't set up for this build of Benched Parents yet.");
    }
    throw e;
  }
}
