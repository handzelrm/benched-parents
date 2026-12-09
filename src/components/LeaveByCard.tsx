import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { EventKind } from '../domain/types';
import { DRIVE_CHOICES, EARLY_CHOICES, REMIND_CHOICES } from '../lib/leaveBy';
import { notificationsAllowed } from '../lib/leaveReminders';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Card, SectionTitle } from './ui';

const KINDS: { kind: EventKind; label: string }[] = [
  { kind: 'game', label: 'Games' },
  { kind: 'practice', label: 'Practices' },
  { kind: 'event', label: 'Other events' },
];

/** Family tab: when to leave for games and practices, and how early to get there. */
export function LeaveByCard() {
  const d = useData();
  const p = d.leavePrefs;
  const [locating, setLocating] = useState(false);
  const [editingHome, setEditingHome] = useState(false);
  const [address, setAddress] = useState('');

  const toggle = async (on: boolean) => {
    if (on && !(await notificationsAllowed(true))) {
      Alert.alert('Notifications are off', 'Allow notifications for Benched Parents in Android settings to get leave-by reminders.');
      return;
    }
    d.setLeavePrefs({ on });
  };
  const setHome = async () => {
    setLocating(true);
    try {
      if (!(await d.setHomeHere())) Alert.alert("Couldn't find your location", 'Allow location for Benched Parents, or type your home address instead.');
      else setEditingHome(false);
    } catch (e) {
      Alert.alert("Couldn't find your location", e instanceof Error ? e.message : String(e));
    } finally {
      setLocating(false);
    }
  };
  const saveAddress = async () => {
    setLocating(true);
    try {
      const typed = address;
      const m = await d.findHomeAddress(typed);
      if (!m) {
        Alert.alert("Couldn't find that address", 'Check the street and town, for example "12 Oak St, Bethel Park, PA".');
        return;
      }
      Alert.alert('Is this your home?', [m.street, m.place].filter(Boolean).join('\n') || 'Found a match with no street or town.', [
        { text: 'Not right', style: 'cancel' },
        { text: 'Use this', onPress: () => { d.setHomeMatch(m, typed); setEditingHome(false); setAddress(''); } },
      ]);
    } catch (e) {
      Alert.alert("Couldn't find that address", e instanceof Error ? e.message : String(e));
    } finally {
      setLocating(false);
    }
  };

  return (
    <>
      <SectionTitle>Leave-by reminders</SectionTitle>
      <Card>
        <View style={s.row}>
          <Ionicons name="alarm-outline" size={20} color={p.on ? C.ok : C.faint} />
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Remind me when to leave</Text>
            <Text style={s.meta}>For the next week of games and practices: start time, minus how early to arrive, minus the drive.</Text>
          </View>
          <Switch value={p.on} onValueChange={toggle} accessibilityLabel="Leave-by reminders" />
        </View>

        <Text style={s.h}>Arrive early</Text>
        {KINDS.map((k) => (
          <View key={k.kind} style={{ gap: 4 }}>
            <Text style={s.label}>{k.label}</Text>
            <Chips values={EARLY_CHOICES} value={p.early[k.kind]} onPick={(v) => d.setLeavePrefs({ early: { ...p.early, [k.kind]: v } })}
              label={(v) => (v === 0 ? 'On time' : `${v} min`)} />
          </View>
        ))}
        <View style={s.row}>
          <Text style={[s.label, { flex: 1 }]}>Use the team's arrival time when TeamSnap has one</Text>
          <Switch value={p.useTeamTime} onValueChange={(v) => d.setLeavePrefs({ useTeamTime: v })} accessibilityLabel="Use the team's arrival time" />
        </View>

        <Text style={s.h}>Remind me</Text>
        <Chips values={REMIND_CHOICES} value={p.remindBefore} onPick={(v) => d.setLeavePrefs({ remindBefore: v })}
          label={(v) => (v === 0 ? 'At leave time' : `${v} min before`)} />

        <Text style={s.h}>Drive time</Text>
        {p.home && !editingHome ? (
          <View style={s.row}>
            <Ionicons name="home-outline" size={18} color={C.ok} />
            <View style={{ flex: 1 }}>
              <Text style={s.label} numberOfLines={2}>Home: {p.home.label ?? 'set'}{p.home.label === 'Current location' && p.home.area ? ` (${p.home.area})` : ''}</Text>
              <Text style={s.meta}>Drive times are estimated from here.</Text>
            </View>
            <Text style={s.link} onPress={() => setEditingHome(true)}>Change</Text>
            <Text style={s.link} onPress={() => d.setLeavePrefs({ home: undefined })}>Clear</Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={s.label}>Home address</Text>
            <TextInput style={s.input} value={address} onChangeText={setAddress} placeholder="Street, town, state" placeholderTextColor={C.faint}
              autoComplete="street-address" textContentType="fullStreetAddress" returnKeyType="done" onSubmitEditing={saveAddress}
              accessibilityLabel="Home address" />
            <View style={[s.row, { gap: 16 }]}>
              <Text style={[s.link, (!address.trim() || locating) && { color: C.faint }]} onPress={address.trim() && !locating ? saveAddress : undefined}>
                {locating ? 'Finding…' : 'Find address'}
              </Text>
              <Text style={s.link} onPress={locating ? undefined : setHome}>Use where I am now</Text>
              {p.home && <Text style={[s.link, { color: C.sub }]} onPress={() => setEditingHome(false)}>Cancel</Text>}
            </View>
          </View>
        )}
        <Text style={s.label}>When a rink's distance isn't known</Text>
        <Chips values={DRIVE_CHOICES} value={p.defaultDrive} onPick={(v) => d.setLeavePrefs({ defaultDrive: v })} label={(v) => `${v} min`} />
        <Text style={s.meta}>Home stays on this phone. Estimates assume normal traffic; set the real drive time for a rink from any event at it.</Text>
      </Card>
    </>
  );
}

export function Chips({ values, value, onPick, label }: { values: number[]; value: number; onPick: (v: number) => void; label: (v: number) => string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {values.map((v) => (
        <Pressable key={v} onPress={() => onPick(v)} style={[s.chip, value === v && s.chipOn]} accessibilityState={{ selected: value === v }}>
          <Text style={[s.chipText, value === v && { color: '#fff' }]}>{label(v)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  title: { fontSize: 15, fontWeight: '700', color: C.text },
  h: { fontSize: 14, fontWeight: '800', color: C.text, marginTop: 10 },
  label: { fontSize: 13, color: C.text },
  meta: { fontSize: 12, color: C.sub },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: C.text },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600', fontSize: 13 },
});
