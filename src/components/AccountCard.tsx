import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { friendlyAuthError, LOCK_AFTER } from '../lib/accountRules';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { Card, SectionTitle } from './ui';

/** The Family tab's account section: who's signed in, biometric unlock, password, sign out, delete. */
export function AccountCard() {
  const auth = useAuth();
  const [bioLabel, setBioLabel] = useState<string | undefined>();
  useEffect(() => { auth.biometricLabel().then(setBioLabel).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!auth.enabled || !auth.signedIn) return null;

  const toggleBio = async (on: boolean) => {
    const ok = await auth.setBiometric(on).catch(() => false);
    if (on && !ok) Alert.alert('Not turned on', 'The fingerprint check didn’t finish. Try again.');
  };
  const confirmDelete = () => Alert.alert(
    'Delete your Benched Parents account?',
    'Your account and your username go for good. Things kept only on this phone (teams, chats, stats) stay until you remove Benched Parents.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete account', style: 'destructive', onPress: () => auth.deleteAccount().catch((e) => Alert.alert("Couldn't delete the account", friendlyAuthError(e))) },
    ],
  );

  return (
    <>
      <SectionTitle>Account</SectionTitle>
      <Card>
        <View style={s.row}>
          <Ionicons name="person-circle-outline" size={28} color={C.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{auth.username ?? '…'}</Text>
            <Text style={s.meta}>{auth.email}</Text>
          </View>
        </View>
        <View style={s.row}>
          <Ionicons name="finger-print" size={22} color={bioLabel ? (auth.biometric ? C.ok : C.sub) : C.faint} />
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{bioLabel ? `${bioLabel} unlock` : 'Fingerprint unlock'}</Text>
            <Text style={s.meta}>
              {bioLabel ? 'Asks when Benched Parents opens, so you don’t need your password.' : 'Set up a fingerprint in your phone’s Settings to use this.'}
            </Text>
          </View>
          <Switch value={auth.biometric} disabled={!bioLabel} onValueChange={toggleBio} accessibilityLabel="Fingerprint unlock" />
        </View>
        {auth.biometric && (
          <View style={{ paddingLeft: 34, paddingBottom: 6, gap: 6 }}>
            <Text style={s.meta}>Ask again after Benched Parents is away for</Text>
            <View style={s.chips}>
              {LOCK_AFTER.map((o) => {
                const on = auth.lockAfter === o.key;
                return (
                  <Pressable key={o.key} onPress={() => auth.setLockAfter(o.key)} style={[s.chip, on && s.chipOn]}
                    accessibilityRole="button" accessibilityState={{ selected: on }}>
                    <Text style={[s.chipText, on && { color: '#fff' }]}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        <Text style={[s.meta, { paddingLeft: 34 }]}>You stay signed in on this phone until you tap Sign out.</Text>
        <Pressable style={s.row} onPress={() => router.push('/reset-password')} accessibilityRole="button">
          <Ionicons name="key-outline" size={22} color={C.sub} />
          <Text style={[s.label, { flex: 1 }]}>{auth.hasPassword ? 'Change password' : 'Add a password'}</Text>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </Pressable>
        <Pressable style={s.row} onPress={() => auth.signOut()} accessibilityRole="button">
          <Ionicons name="log-out-outline" size={22} color={C.sub} />
          <Text style={[s.label, { flex: 1 }]}>Sign out</Text>
        </Pressable>
        <Pressable style={s.row} onPress={confirmDelete} accessibilityRole="button">
          <Ionicons name="trash-outline" size={22} color={C.danger} />
          <Text style={[s.label, { flex: 1, color: C.danger }]}>Delete account</Text>
        </Pressable>
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  name: { fontSize: 17, fontWeight: '800', color: C.text },
  label: { fontSize: 15, fontWeight: '600', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: C.accent },
});
