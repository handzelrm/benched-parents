import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { friendlyAuthError } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { KeyboardScrollView } from './KeyboardScrollView';

/** The frame every account screen shares: app icon, title, a line of explanation, then the form. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardScrollView contentContainerStyle={[s.page, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled">
      <Image source={require('../../assets/icon.png')} style={s.logo} accessibilityIgnoresInvertColors />
      <Text style={s.title} accessibilityRole="header">{title}</Text>
      {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
      <View style={s.form}>{children}</View>
    </KeyboardScrollView>
  );
}

export function Field({ label, error, hint, ...input }: TextInputProps & { label: string; error?: string; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.faint} {...input} style={[s.input, !!error && { borderColor: C.danger }]} accessibilityLabel={label} />
      {error ? <Text style={s.error}>{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function PasswordField(props: TextInputProps & { label: string; error?: string; hint?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <View>
      <Field {...props} secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} />
      <Pressable onPress={() => setShown((v) => !v)} style={s.eye} hitSlop={10}
        accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'}>
        <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={C.sub} />
      </Pressable>
    </View>
  );
}

export function TextLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}>
      <Text style={s.link}>{title}</Text>
    </Pressable>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'ok'; children: React.ReactNode }) {
  const bg = kind === 'error' ? '#FDECEC' : kind === 'ok' ? C.okSoft : C.accentSoft;
  const fg = kind === 'error' ? C.danger : kind === 'ok' ? C.ok : C.text;
  return <View style={[s.notice, { backgroundColor: bg }]}><Text style={{ color: fg, fontSize: 14, lineHeight: 20 }}>{children}</Text></View>;
}

/**
 * "Continue with Google", then a divider before the email form. The first Google sign-in creates
 * the account; it signs in to an existing account with the same Gmail address.
 */
export function GoogleSignIn() {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const go = async () => {
    setBusy(true); setError(undefined);
    try {
      await auth.signInWithGoogle();
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Pressable onPress={go} disabled={busy} accessibilityRole="button" accessibilityLabel="Continue with Google"
        style={({ pressed }) => [s.google, { opacity: busy ? 0.6 : pressed ? 0.8 : 1 }]}>
        <Ionicons name="logo-google" size={18} color={C.text} />
        <Text style={s.googleText}>{busy ? 'Opening Google…' : 'Continue with Google'}</Text>
      </Pressable>
      {!!error && <Notice kind="error">{error}</Notice>}
      <View style={s.orRow} accessible={false}>
        <View style={s.orLine} /><Text style={s.orText}>or use email</Text><View style={s.orLine} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  google: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 48, borderRadius: 12,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  googleText: { fontSize: 16, fontWeight: '700', color: C.text },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: C.line },
  orText: { color: C.sub, fontSize: 13 },
  page: { paddingHorizontal: 24, gap: 6, flexGrow: 1 },
  logo: { width: 64, height: 64, borderRadius: 16, alignSelf: 'center', marginBottom: 10 },
  title: { fontSize: 26, fontWeight: '800', color: C.text, textAlign: 'center' },
  subtitle: { fontSize: 15, color: C.sub, textAlign: 'center', lineHeight: 21 },
  form: { gap: 14, marginTop: 20 },
  label: { fontWeight: '700', color: C.text },
  input: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 10, paddingHorizontal: 12, minHeight: 48, fontSize: 16, color: C.text },
  error: { color: C.danger, fontSize: 13 },
  hint: { color: C.sub, fontSize: 13 },
  eye: { position: 'absolute', right: 12, top: 36 },
  link: { color: C.accent, fontWeight: '700', fontSize: 15 },
  notice: { borderRadius: 10, padding: 12 },
});
