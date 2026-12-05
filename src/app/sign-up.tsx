import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AuthShell, GoogleSignIn, Field, Notice, PasswordField, TextLink } from '../components/AuthForm';
import { Button } from '../components/ui';
import { friendlyAuthError, passwordProblem, usernameProblem, validEmail } from '../lib/accountRules';
import { supabase } from '../lib/supabase';
import { useAuth } from '../store/AuthContext';

export default function SignUp() {
  const auth = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [takenName, setTakenName] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sentTo, setSentTo] = useState<string>();

  // Check the username as it's typed (after a short pause).
  useEffect(() => {
    if (!supabase || usernameProblem(username)) return;
    const name = username.trim();
    const t = setTimeout(() => {
      supabase!.rpc('username_available', { name }).then(({ data }) => { if (data === false) setTakenName(name.toLowerCase()); });
    }, 400);
    return () => clearTimeout(t);
  }, [username]);
  const taken = takenName === username.trim().toLowerCase();

  const nameErr = username ? usernameProblem(username) ?? (taken ? 'That username is taken.' : undefined) : undefined;
  const emailErr = email && !validEmail(email) ? "That doesn't look like an email address." : undefined;
  const pwErr = password ? passwordProblem(password, [username.trim(), email.split('@')[0]]) : undefined;
  const confirmErr = confirm && confirm !== password ? "The passwords don't match." : undefined;
  const ok = !usernameProblem(username) && !taken && validEmail(email) && !passwordProblem(password, [username.trim(), email.split('@')[0]]) && confirm === password;

  const submit = async () => {
    setBusy(true); setError(undefined);
    try {
      const r = await auth.signUp(email, username, password);
      if (r.needsConfirm) setSentTo(email.trim());
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle={`We sent a link to ${sentTo}. Open it on this phone to finish creating your account.`}>
        <Notice>No email? Check spam, or send it again. The link works once.</Notice>
        <Button title="Send it again" kind="secondary" onPress={() => auth.resendConfirm(sentTo).catch((e) => setError(friendlyAuthError(e)))} />
        {!!error && <Notice kind="error">{error}</Notice>}
        <TextLink title="Back to sign in" onPress={() => router.replace('/sign-in')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="Your username is what other parents see on rink ratings.">
      <GoogleSignIn />
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
        autoComplete="username-new" placeholder="e.g. rinkside_mom" error={nameErr} hint="3–24 letters, numbers, dots or underscores." />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com"
        error={emailErr} hint="For signing in and resetting your password. Never shown to others." />
      <PasswordField label="Password" value={password} onChangeText={setPassword} autoComplete="new-password"
        textContentType="newPassword" error={pwErr} hint="At least 10 characters. A few words together works well." />
      <PasswordField label="Confirm password" value={confirm} onChangeText={setConfirm} autoComplete="new-password"
        textContentType="newPassword" error={confirmErr} onSubmitEditing={() => ok && submit()} />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Button title={busy ? 'Creating account…' : 'Create account'} disabled={busy || !ok} onPress={submit} />
      <TextLink title="Already have an account? Sign in" onPress={() => router.replace('/sign-in')} />
    </AuthShell>
  );
}
