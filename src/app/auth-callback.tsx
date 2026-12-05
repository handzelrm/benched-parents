import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { AuthShell, Notice, TextLink } from '../components/AuthForm';
import { friendlyAuthError, parseAuthLink } from '../lib/accountRules';
import { lastAuthLink } from '../lib/authReturn';
import { useAuth } from '../store/AuthContext';

/**
 * Where the confirm-email and reset-password links, and Google sign-in, land: trades the link's
 * one-time code for a sign-in. (On Android, Google's return also reaches the sign-in screen's
 * browser session; both share one exchange.)
 */
export default function AuthCallback() {
  const { code, next, error_description } = useLocalSearchParams<{ code?: string; next?: string; error_description?: string }>();
  const auth = useAuth();
  // The full link, for the error Supabase puts after '#' (the router only passes the '?' part).
  const full = lastAuthLink();
  const link = full ? parseAuthLink(full) : undefined;
  const linkError = error_description ?? (!code ? link?.error : undefined);
  const [error, setError] = useState<string | undefined>(linkError);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !code || linkError) return;
    started.current = true;
    auth.finishEmailLink(code)
      .then(() => router.replace(next === 'reset' ? '/reset-password' : '/'))
      .catch((e) => setError(friendlyAuthError(e)));
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const google = next === 'google' || !!link?.google;
  const reset = next === 'reset';
  // Already signed in (Google's return can arrive twice on Android, and the first one signed in):
  // a link without its code has nothing left to do, so go into the app.
  const home = auth.needsUsername ? '/choose-username' : '/';
  useEffect(() => {
    if (auth.signedIn && !reset && (!code || error)) router.replace(home);
  }, [auth.signedIn, code, error, reset, home]);
  // "Back to sign in" can't open the sign-in screen while signed in (it's only there when signed out).
  const back = () => router.replace(auth.signedIn ? home : '/sign-in');

  if (error || !code) {
    if (google) {
      return (
        <AuthShell title="Google sign-in didn't finish" subtitle="Nothing was changed. You can try again, or use your email and password.">
          <Notice kind="error">{friendlyAuthError(error ?? 'Google sign-in did not finish. Try again.')}</Notice>
          <TextLink title={auth.signedIn ? 'Continue' : 'Back to sign in'} onPress={back} />
        </AuthShell>
      );
    }
    return (
      <AuthShell title="That link didn't work" subtitle="Links work once, expire after an hour, and must be opened on the phone where you asked for them.">
        <Notice kind="error">{error ?? 'The link was missing its code.'}</Notice>
        <TextLink title={reset ? 'Send a new reset link' : auth.signedIn ? 'Continue' : 'Back to sign in'}
          onPress={() => (reset && !auth.signedIn ? router.replace('/forgot-password') : back())} />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={reset ? 'Opening password reset…' : google ? 'Signing in with Google…' : 'Confirming your email…'}>
      <ActivityIndicator size="large" />
    </AuthShell>
  );
}
