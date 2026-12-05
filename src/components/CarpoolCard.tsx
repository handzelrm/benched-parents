import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SportEvent } from '../domain/types';
import { eventShareKey } from '../lib/familyShare';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Card } from './ui';

/** The key carpool uses for an event: the same on both parents' phones. */
export const carpoolKey = (e: SportEvent) => eventShareKey(e) ?? e.id;

/** "Who's driving": shared with the co-parent when the family is shared, else kept on this phone. */
export function CarpoolCard({ event }: { event: SportEvent }) {
  const auth = useAuth();
  const d = useData();
  const key = carpoolKey(event);
  const driver = d.carpool[key];
  const [typing, setTyping] = useState(false);
  const [other, setOther] = useState('');

  const me = auth.username ?? 'Me';
  const others = (d.family?.members ?? []).filter((m) => m.userId !== auth.session?.user.id && m.username).map((m) => m.username!);
  const choices = [...new Set([me, ...others])];
  const set = (name: string | undefined) => {
    setTyping(false); setOther('');
    d.setDriver(key, name).catch((e) => Alert.alert("Couldn't save who's driving", e instanceof Error ? e.message : String(e)));
  };

  return (
    <Card>
      <View style={s.head}>
        <Ionicons name="car-outline" size={20} color={C.accent} />
        <Text style={[s.label, { flex: 1 }]}>{driver ? `${driver} is driving` : "Who's driving?"}</Text>
        {!!driver && (
          <Pressable onPress={() => set(undefined)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear driver">
            <Text style={s.clear}>Clear</Text>
          </Pressable>
        )}
      </View>
      <View style={s.chips}>
        {choices.map((c) => (
          <Pressable key={c} onPress={() => set(c)} style={[s.chip, driver === c && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: driver === c }}>
            <Text style={[s.chipText, driver === c && { color: '#fff' }]}>{c === me ? `${c} (me)` : c}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setTyping((t) => !t)} style={[s.chip, !!driver && !choices.includes(driver) && s.chipOn]} accessibilityRole="button">
          <Text style={[s.chipText, !!driver && !choices.includes(driver) && { color: '#fff' }]}>Someone else…</Text>
        </Pressable>
      </View>
      {typing && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={other} onChangeText={setOther} placeholder="Grandma, the Smiths…" placeholderTextColor={C.faint} autoFocus maxLength={40}
            style={s.input} onSubmitEditing={() => other.trim() && set(other)} returnKeyType="done" accessibilityLabel="Driver's name" />
          <Pressable onPress={() => other.trim() && set(other)} style={s.save} accessibilityRole="button">
            <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
          </Pressable>
        </View>
      )}
      <Text style={s.meta}>{d.family ? 'Your co-parent sees this too.' : 'Only on this phone. Share your family on the Family tab so your co-parent sees it.'}</Text>
      {!!d.teamKeyOf(event.teamId) && (
        <CarpoolBoardLink title="Need a ride or have seats?" sub="Ask other parents on the carpool board" params={{ event: event.id }} />
      )}
    </Card>
  );
}

/** A row that opens the team carpool board, optionally for one team or event. */
export function CarpoolBoardLink({ title, sub, params, divider = true }: { title: string; sub: string; params?: { team?: string; event?: string }; divider?: boolean }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/carpool', params })} style={[s.boardLink, !divider && { paddingTop: 0, borderTopWidth: 0 }]} accessibilityRole="link">
      <Ionicons name="people-outline" size={20} color={C.accent} />
      <View style={{ flex: 1 }}>
        <Text style={s.boardTitle}>{title}</Text>
        <Text style={s.meta}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.faint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  boardLink: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  boardTitle: { fontWeight: '700', color: C.accent, fontSize: 15 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontWeight: '700', color: C.text, fontSize: 15 },
  clear: { color: C.accent, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600' },
  input: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  save: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  meta: { fontSize: 12, color: C.sub },
});
