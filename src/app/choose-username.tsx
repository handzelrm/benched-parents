import { useEffect, useState } from 'react';
import { AuthShell, Field, Notice, TextLink } from '../components/AuthForm';
import { Button } from '../components/ui';
import { friendlyAuthError, usernameProblem } from '../lib/accountRules';
import { supabase } from '../lib/supabase';
import { useAuth } from '../store/AuthContext';

/**
 * Shown once after a first Google sign-in (or for an account made in the Supabase dashboard): the
 * account has a placeholder name like user_3f9a1c2b7d until the parent picks one.
 */
export default function ChooseUsername() {
  const auth = useAuth();
  const [username, setUsername] = useState('');
  const [takenName, setTakenName] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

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

  const submit = async () => {
    setBusy(true); setError(undefined);
    try {
      await auth.changeUsername(username);
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Pick a username" subtitle="It's what other parents see on rink ratings and the carpool board. Your email stays private.">
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoFocus
        autoComplete="username-new" placeholder="e.g. rinkside_mom" error={nameErr} hint="3–24 letters, numbers, dots or underscores."
        onSubmitEditing={() => !usernameProblem(username) && !taken && submit()} returnKeyType="done" />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Button title={busy ? 'Saving…' : 'Continue'} disabled={busy || !!usernameProblem(username) || taken} onPress={submit} />
      {!!auth.email && <Notice>Signed in as {auth.email}</Notice>}
      <TextLink title="Sign out" onPress={() => { auth.signOut().catch(() => {}); }} />
    </AuthShell>
  );
}
