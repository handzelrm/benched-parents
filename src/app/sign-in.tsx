import { router } from 'expo-router';
import { useState } from 'react';
import { AuthShell, GoogleSignIn, Field, Notice, PasswordField, TextLink } from '../components/AuthForm';
import { Button } from '../components/ui';
import { friendlyAuthError, validEmail } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';

export default function SignIn() {
  const auth = useAuth();
  const [email, setEmail] = useState(auth.lastEmail ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  const submit = async () => {
    setBusy(true); setError(undefined); setUnconfirmed(false);
    try {
      await auth.signIn(email, password);
    } catch (e) {
      setError(friendlyAuthError(e));
      setUnconfirmed(String((e as Error)?.message ?? '').toLowerCase().includes('not confirmed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in to Benched Parents" subtitle="All your kids' games in one place.">
      <GoogleSignIn />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com" />
      <PasswordField label="Password" value={password} onChangeText={setPassword} autoComplete="current-password"
        textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
      {!!error && <Notice kind="error">{error}</Notice>}
      {unconfirmed && (resent
        ? <Notice kind="ok">Sent a new confirmation link to {email.trim()}.</Notice>
        : <TextLink title="Send the confirmation email again" onPress={() => auth.resendConfirm(email).then(() => setResent(true)).catch((e) => setError(friendlyAuthError(e)))} />)}
      <Button title={busy ? 'Signing in…' : 'Sign in'} disabled={busy || !validEmail(email) || !password} onPress={submit} />
      <TextLink title="Forgot your password?" onPress={() => router.push('/forgot-password')} />
      <TextLink title="New here? Create an account" onPress={() => router.push('/sign-up')} />
    </AuthShell>
  );
}
