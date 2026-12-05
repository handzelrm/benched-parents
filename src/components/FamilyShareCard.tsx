import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Button, Card, SectionTitle } from './ui';

const message = (e: unknown) => {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/could not find the function|families|schema cache/i.test(m) && !/already|code/i.test(m)) return 'The server needs its latest setup (0004_sharing.sql) for this.';
  return m;
};

/**
 * Sharing the family with a co-parent: one creates it and shares a 6-letter code, the other joins
 * with it. Kids, which kid is on which team, hidden teams, stats and carpool are then the same on
 * both phones. Team connections (TeamSnap sign-in, GameChanger) stay per phone.
 */
export function FamilyShareCard() {
  const auth = useAuth();
  const d = useData();
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!auth.enabled || !auth.signedIn) return null;

  const run = async (f: () => Promise<void>, failTitle: string) => {
    setBusy(true);
    try { await f(); } catch (e) { Alert.alert(failTitle, message(e)); } finally { setBusy(false); }
  };
  const fam = d.family;
  const others = fam?.members.filter((m) => m.userId !== auth.session?.user.id) ?? [];
  const share = () => Share.share({
    message: `Join our family in Benched Parents: Family tab → Share with a co-parent → Join, and enter ${fam!.code}`,
  }).catch(() => {});
  const leave = () => Alert.alert(
    'Leave this family?',
    'Your kids and teams stay on this phone as they are now, but stop updating from the other parent. Carpool goes back to this phone only.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => run(d.leaveFamily, "Couldn't leave") }],
  );

  return (
    <>
      <SectionTitle>Share with a co-parent</SectionTitle>
      <Card>
        {fam === undefined ? (
          <Text style={s.meta}>Checking…</Text>
        ) : fam ? (
          <>
            <View style={s.row}>
              <Ionicons name="people" size={22} color={C.ok} />
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{others.length ? `Shared with ${others.map((m) => m.username ?? 'a parent').join(', ')}` : 'Waiting for your co-parent'}</Text>
                <Text style={s.meta}>Kids, team assignments, stats and who's driving stay the same on both phones.</Text>
              </View>
            </View>
            <View style={s.codeBox}>
              <Text style={s.meta}>Invite code</Text>
              <Text style={s.code} selectable>{fam.code}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button title="Send code" icon="share-outline" onPress={share} /></View>
              <View style={{ flex: 1 }}><Button title="New code" kind="secondary" disabled={busy} onPress={() => run(d.newFamilyCode, "Couldn't make a new code")} /></View>
            </View>
            <Text style={s.meta}>Each parent connects TeamSnap and GameChanger on their own phone; sign-ins aren't shared.</Text>
            {!!d.familyError && <Text style={[s.meta, { color: C.danger }]}>Last sync failed: {message(d.familyError)}</Text>}
            <Pressable onPress={leave} style={s.row} accessibilityRole="button">
              <Ionicons name="exit-outline" size={20} color={C.danger} />
              <Text style={[s.title, { color: C.danger }]}>Leave family</Text>
            </Pressable>
          </>
        ) : joining ? (
          <>
            <Text style={s.meta}>Enter the code from your co-parent's Benched Parents. Kids with the same name are matched up; anything else you set up here is added.</Text>
            <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase())} placeholder="ABC234" placeholderTextColor={C.faint}
              autoCapitalize="characters" autoCorrect={false} maxLength={6} style={s.input} accessibilityLabel="Invite code" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button title={busy ? 'Joining…' : 'Join'} disabled={busy || code.trim().length !== 6}
                  onPress={() => run(async () => { await d.joinFamily(code); setJoining(false); setCode(''); }, "Couldn't join")} />
              </View>
              <View style={{ flex: 1 }}><Button title="Cancel" kind="secondary" onPress={() => setJoining(false)} /></View>
            </View>
          </>
        ) : (
          <>
            <Text style={s.meta}>
              Share kids, team assignments, stats and who's driving with your co-parent, so you both see the same thing.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button title="Start sharing" icon="people-outline" disabled={busy} onPress={() => run(d.createFamily, "Couldn't start sharing")} /></View>
              <View style={{ flex: 1 }}><Button title="I have a code" kind="secondary" onPress={() => setJoining(true)} /></View>
            </View>
          </>
        )}
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  title: { fontSize: 15, fontWeight: '700', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  codeBox: { alignItems: 'center', paddingVertical: 10, gap: 2 },
  code: { fontSize: 30, fontWeight: '800', letterSpacing: 6, color: C.text },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 22, letterSpacing: 4, color: C.text, textAlign: 'center' },
});
