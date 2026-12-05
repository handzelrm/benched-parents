import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { friendlyAuthError } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { Notice, PasswordField, TextLink } from './AuthForm';
import { Button } from './ui';

/** What to say when a fingerprint scan didn't unlock; nothing when the parent just cancelled. */
function scanMessage(error: string | undefined, hasPassword = true): string | undefined {
  if (!error || error === 'user_cancel' || error === 'system_cancel' || error === 'app_cancel') return undefined;
  // A Google account without a password: the way back in is signing out and in with Google.
  const other = hasPassword ? 'use your password' : 'sign out and sign in with Google again';
  if (error === 'lockout') return `Too many tries. Wait 30 seconds, or ${other}.`;
  if (error === 'not_enrolled' || error === 'not_available' || error === 'passcode_not_set') return `Fingerprint isn't set up on this phone. ${other[0].toUpperCase()}${other.slice(1)}.`;
  return `Fingerprint didn't work. Try again, or ${other}.`;
}

/**
 * Covers the app until a fingerprint (or face) scan, or the account password. Either way the
 * parent stays signed in; only "Sign out" here ends the session.
 */
export function LockScreen() {
  const auth = useAuth();
  const asked = useRef(false);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [scanError, setScanError] = useState<string>();
  const scan = () => {
    setScanError(undefined);
    auth.unlock().then((e) => setScanError(scanMessage(e, auth.hasPassword))).catch(() => setScanError(scanMessage('unknown', auth.hasPassword)));
  };
  useEffect(() => {
    if (!auth.locked) { asked.current = false; return; }
    if (asked.current) return;
    // Ask once the app is on screen: a prompt shown while the phone is locked never finishes.
    const ask = () => { if (asked.current || AppState.currentState !== 'active') return; asked.current = true; scan(); };
    ask();
    const sub = AppState.addEventListener('change', ask);
    return () => sub.remove();
  }, [auth.locked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!auth.locked) return null;

  const submit = async () => {
    setBusy(true); setError(undefined);
    try {
      await auth.unlockWithPassword(password);
      setPassword(''); setUsePassword(false);
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.cover} behavior={Platform.OS === 'ios' ? 'padding' : undefined} accessibilityViewIsModal>
      <Image source={require('../../assets/icon.png')} style={s.logo} />
      <Text style={s.title}>Benched Parents is locked</Text>
      {!!auth.username && <Text style={s.sub}>Signed in as {auth.username}</Text>}
      <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 24 }}>
        {usePassword ? (
          <>
            <PasswordField label="Password" value={password} onChangeText={setPassword} autoFocus
              autoComplete="current-password" textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
            {!!error && <Notice kind="error">{error}</Notice>}
            <Button title={busy ? 'Unlocking…' : 'Unlock'} disabled={busy || !password} onPress={submit} />
            <TextLink title="Use fingerprint instead" onPress={() => { setUsePassword(false); scan(); }} />
          </>
        ) : (
          <>
            {!!scanError && <Notice kind="error">{scanError}</Notice>}
            <Button title="Unlock" icon="finger-print" onPress={scan} />
            {auth.hasPassword && <TextLink title="Use password instead" onPress={() => setUsePassword(true)} />}
          </>
        )}
        <TextLink title="Sign out" onPress={() => { auth.signOut().catch(() => {}); }} />
      </View>
      <Ionicons name="lock-closed" size={16} color={C.faint} style={{ marginTop: 18 }} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 },
  logo: { width: 72, height: 72, borderRadius: 18, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '800', color: C.text },
  sub: { fontSize: 14, color: C.sub, marginTop: 4 },
});
