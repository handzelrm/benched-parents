import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import { Card } from '../components/ui';
import { dayLabel, timeLabel } from '../lib/dates';
import { addNeeded, claim, extrasError, removeNeeded, SIGNUP_LISTS, signupView, unclaim, type SignupItem, type SignupList } from '../lib/teamExtras';
import { useData } from '../store/DataContext';
import { useSignups } from '../store/useSignups';
import { C } from '../theme';

/** Kid snack and tailgate sign-ups for one event: claim a suggested item, add your own, or mark what's needed. */
export default function Signups() {
  const params = useLocalSearchParams<{ event: string; list?: string }>();
  const d = useData();
  const event = d.allEvents.find((e) => e.id === params.event);
  const su = useSignups(event);
  const [list, setList] = useState<SignupList>(params.list === 'tailgate' ? 'tailgate' : 'snack');
  const [noting, setNoting] = useState<string>();
  const [note, setNote] = useState('');
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<string>();

  if (!event) return <Text style={{ padding: 20 }}>This event is no longer on the schedule.</Text>;
  if (!su.on) return <Text style={{ padding: 20 }}>Sign in, and connect this team, to sign up.</Text>;

  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key);
    try { await f(); await su.reload(); } catch (e) { Alert.alert("Couldn't save that", extrasError(e)); await su.reload(); } finally { setBusy(undefined); }
  };
  const items = signupView(su.rows, list);
  const meta = SIGNUP_LISTS.find((l) => l.key === list)!;
  const keyOf = (it: SignupItem) => it.id ?? `s:${it.item}`;
  const bring = (it: SignupItem) => run(keyOf(it), async () => { await claim(su.ref!, it, noting === keyOf(it) ? note : ''); setNoting(undefined); setNote(''); });

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={su.reload} />}>
      <Stack.Screen options={{ title: "Who's bringing what" }} />
      <Card>
        <Text style={s.event}>{d.teamById.get(event.teamId)?.name} · {event.title}</Text>
        <Text style={s.meta}>{dayLabel(event.start)} {timeLabel(event.start)}{event.location ? ` · ${event.location.split(',')[0]}` : ''}</Text>
      </Card>

      <View style={s.seg}>
        {SIGNUP_LISTS.map((l) => (
          <Pressable key={l.key} onPress={() => setList(l.key)} style={[s.segBtn, list === l.key && s.segOn]} accessibilityState={{ selected: list === l.key }}>
            <Ionicons name={l.icon as keyof typeof Ionicons.glyphMap} size={16} color={list === l.key ? '#fff' : C.accent} />
            <Text style={[s.segText, list === l.key && { color: '#fff' }]}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.meta}>{meta.hint}. Tap "I'll bring it" on anything below, or add your own.</Text>
      {!!su.error && <Text style={{ color: C.danger }}>{su.error}</Text>}
      {!su.loaded && <ActivityIndicator />}

      <Card>
        {items.map((it) => {
          const k = keyOf(it);
          const mine = !!it.claimedBy && it.claimedBy === su.me;
          return (
            <View key={k} style={s.item}>
              <View style={s.itemHead}>
                <Ionicons name={it.claimedBy ? 'checkmark-circle' : it.id ? 'alert-circle-outline' : 'ellipse-outline'} size={20}
                  color={it.claimedBy ? C.ok : it.id ? C.warn : C.faint} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.name, !it.id && { color: C.sub, fontWeight: '500' }]}>{it.item}</Text>
                  <Text style={[s.status, { color: it.claimedBy ? C.ok : it.id ? C.warn : C.faint }]}>
                    {it.claimedBy ? `${mine ? 'You' : it.claimer ?? 'A parent'}${mine ? "'re" : ' is'} bringing it${it.note ? ` · ${it.note}` : ''}` : it.id ? 'Needed' : 'Idea'}
                  </Text>
                </View>
                {busy === k ? <ActivityIndicator /> : mine ? (
                  <Text style={s.link} onPress={() => run(k, () => unclaim(it, su.me!))}>Can't bring</Text>
                ) : !it.claimedBy ? (
                  <Pressable onPress={() => bring(it)} style={s.bring} accessibilityRole="button" accessibilityLabel={`I'll bring ${it.item}`}>
                    <Text style={s.bringText}>I'll bring it</Text>
                  </Pressable>
                ) : null}
              </View>
              {!it.claimedBy && (noting === k ? (
                <TextInput value={note} onChangeText={setNote} placeholder="Note, e.g. 2 cases, gluten-free" placeholderTextColor={C.faint}
                  maxLength={120} style={s.input} autoFocus onSubmitEditing={() => bring(it)} returnKeyType="done" accessibilityLabel="Note" />
              ) : (
                <View style={{ flexDirection: 'row', gap: 16, paddingLeft: 30 }}>
                  <Text style={s.small} onPress={() => { setNoting(k); setNote(''); }}>Add a note first</Text>
                  {!!it.id && it.addedBy === su.me && <Text style={[s.small, { color: C.sub }]} onPress={() => run(k, () => removeNeeded(it))}>Remove</Text>}
                </View>
              ))}
            </View>
          );
        })}
      </Card>

      <Card>
        <Text style={s.event}>Something else</Text>
        <TextInput value={custom} onChangeText={setCustom} placeholder={list === 'snack' ? 'e.g. Granola bars' : 'e.g. Cornhole set'} placeholderTextColor={C.faint}
          maxLength={60} style={s.input} accessibilityLabel="Item" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable disabled={!custom.trim() || !!busy} onPress={() => run('custom', async () => { await claim(su.ref!, { list, item: custom }); setCustom(''); })}
            style={[s.btn, { backgroundColor: C.accent, opacity: custom.trim() ? 1 : 0.5 }]} accessibilityRole="button">
            <Text style={s.btnText}>I'll bring it</Text>
          </Pressable>
          <Pressable disabled={!custom.trim() || !!busy} onPress={() => run('custom', async () => { await addNeeded(su.ref!, list, custom); setCustom(''); })}
            style={[s.btn, { backgroundColor: C.accentSoft, opacity: custom.trim() ? 1 : 0.5 }]} accessibilityRole="button">
            <Text style={[s.btnText, { color: C.accent }]}>Add as needed</Text>
          </Pressable>
        </View>
        <Text style={s.meta}>Seen by parents on this team who use Benched Parents. Coordinate details in your team chat.</Text>
      </Card>
      <Pressable onPress={() => router.back()} style={{ alignItems: 'center' }}><Text style={s.link}>Back to the event</Text></Pressable>
    </KeyboardScrollView>
  );
}

const s = StyleSheet.create({
  event: { fontSize: 15, fontWeight: '800', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 10, backgroundColor: C.accentSoft },
  segOn: { backgroundColor: C.accent },
  segText: { fontWeight: '700', color: C.accent },
  item: { paddingVertical: 7, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 15, fontWeight: '700', color: C.text },
  status: { fontSize: 13 },
  bring: { backgroundColor: C.accent, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  bringText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
  small: { color: C.accent, fontWeight: '600', fontSize: 12 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
});
