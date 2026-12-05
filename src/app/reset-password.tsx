import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { AuthShell, Notice, PasswordField } from '../components/AuthForm';
import { Button } from '../components/ui';
import { friendlyAuthError, passwordProblem } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';

/** Choose a new password: after a reset link, or from account settings. */
export default function ResetPassword() {
  const auth = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const context = [auth.username ?? '', (auth.email ?? '').split('@')[0]];
  const pwErr = password ? passwordProblem(password, context) : undefined;
  const ok = !passwordProblem(password, context) && confirm === password;

  const submit = async () => {
    setBusy(true); setError(undefined);
    try {
      await auth.updatePassword(password);
      Alert.alert('Password changed', 'Use your new password next time you sign in.');
      if (router.canGoBack()) router.back(); else router.replace('/');
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle={auth.email ? `For ${auth.email}` : undefined}>
      <PasswordField label="New password" value={password} onChangeText={setPassword} autoComplete="new-password"
        textContentType="newPassword" error={pwErr} hint="At least 10 characters." />
      <PasswordField label="Confirm new password" value={confirm} onChangeText={setConfirm} autoComplete="new-password"
        error={confirm && confirm !== password ? "The passwords don't match." : undefined} />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Button title={busy ? 'Saving…' : 'Save new password'} disabled={busy || !ok} onPress={submit} />
    </AuthShell>
  );
}
