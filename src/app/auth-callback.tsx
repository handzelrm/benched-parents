import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { AuthShell, Notice, TextLink } from '../components/AuthForm';
import { friendlyAuthError } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';

/** Where the confirm-email and reset-password links land: trades the link's one-time code for a sign-in. */
export default function AuthCallback() {
  const { code, next, error_description } = useLocalSearchParams<{ code?: string; next?: string; error_description?: string }>();
  const auth = useAuth();
  const [error, setError] = useState<string | undefined>(error_description);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !code || error_description) return;
    started.current = true;
    auth.finishEmailLink(code)
      .then(() => router.replace(next === 'reset' ? '/reset-password' : '/'))
      .catch((e) => setError(friendlyAuthError(e)));
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error || !code) {
    return (
      <AuthShell title="That link didn't work" subtitle="Links work once, expire after an hour, and must be opened on the phone where you asked for them.">
        <Notice kind="error">{error ?? 'The link was missing its code.'}</Notice>
        <TextLink title={next === 'reset' ? 'Send a new reset link' : 'Back to sign in'}
          onPress={() => router.replace(next === 'reset' ? '/forgot-password' : '/sign-in')} />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={next === 'reset' ? 'Opening password reset…' : 'Confirming your email…'}>
      <ActivityIndicator size="large" />
    </AuthShell>
  );
}
