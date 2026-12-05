import { router } from 'expo-router';
import { useState } from 'react';
import { AuthShell, Field, Notice, TextLink } from '../components/AuthForm';
import { Button } from '../components/ui';
import { friendlyAuthError, validEmail } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';

/** Passwords can't be looked up (only a scrambled copy is kept), so this emails a link to set a new one. */
export default function ForgotPassword() {
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true); setError(undefined);
    try { await auth.sendReset(email); setSent(true); } catch (e) { setError(friendlyAuthError(e)); } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Reset your password" subtitle="We'll email you a link to choose a new password.">
      {sent ? (
        <>
          <Notice kind="ok">If there’s a Benched Parents account for {email.trim()}, a reset link is on its way. Open it on this phone.</Notice>
          <TextLink title="Back to sign in" onPress={() => router.replace('/sign-in')} />
        </>
      ) : (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
            keyboardType="email-address" autoComplete="email" placeholder="you@example.com" onSubmitEditing={submit} />
          {!!error && <Notice kind="error">{error}</Notice>}
          <Button title={busy ? 'Sending…' : 'Send reset link'} disabled={busy || !validEmail(email)} onPress={submit} />
          <TextLink title="Back to sign in" onPress={() => router.back()} />
        </>
      )}
    </AuthShell>
  );
}
