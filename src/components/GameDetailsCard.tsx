import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SportEvent } from '../domain/types';
import { eventShareKey } from '../lib/familyShare';
import { extrasError, fromTeamApp, JERSEY_CHOICES, loadGameDetails, mergeDetails, saveGameDetails, type GameDetails } from '../lib/teamExtras';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Card } from './ui';

const FIELDS = [
  { key: 'jersey', label: 'Jersey', icon: 'shirt-outline', placeholder: 'White, Dark, Red…' },
  { key: 'lockerRoom', label: 'Locker room', icon: 'key-outline', placeholder: '4, B, Visitors…' },
  { key: 'rink', label: 'Rink / field', icon: 'location-outline', placeholder: 'Rink 2, Sheet B, Field 3…' },
] as const;

/**
 * Jersey colour, locker room and rink or field for an event: from the team app when it has them,
 * and any parent on the team can add or correct them for everyone.
 */
export function GameDetailsCard({ event }: { event: SportEvent }) {
  const d = useData();
  const auth = useAuth();
  const teamKey = d.teamKeyOf(event.teamId);
  const eventKey = eventShareKey(event);
  const canShare = !!teamKey && !!eventKey && auth.signedIn;
  const [shared, setShared] = useState<GameDetails>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GameDetails>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canShare) return;
    let live = true;
    loadGameDetails(teamKey!, eventKey!).then((x) => { if (live) setShared(x); }, (e) => { if (live) setError(extrasError(e)); });
    return () => { live = false; };
  }, [canShare, teamKey, eventKey]);

  const app = fromTeamApp(event);
  const { value, source } = mergeDetails(app, shared);
  const start = () => { setDraft({ jersey: value.jersey, lockerRoom: value.lockerRoom, rink: value.rink }); setEditing(true); };
  const save = async () => {
    setBusy(true);
    try {
      await saveGameDetails(teamKey!, eventKey!, draft);
      setShared(await loadGameDetails(teamKey!, eventKey!));
      setEditing(false);
    } catch (e) {
      Alert.alert("Couldn't save", extrasError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={s.head}>
        <Text style={[s.title, { flex: 1 }]}>{event.kind === 'game' ? 'Game details' : 'Details'}</Text>
        {canShare && !editing && <Text style={s.link} onPress={start}>{value.jersey || value.lockerRoom || value.rink ? 'Edit' : 'Add'}</Text>}
      </View>
      {!editing && FIELDS.map((f) => (
        <View key={f.key} style={s.row}>
          <Ionicons name={f.icon} size={18} color={value[f.key] ? C.accent : C.faint} />
          <Text style={s.label}>{f.label}</Text>
          <Text style={[s.value, !value[f.key] && { color: C.faint }]} numberOfLines={1}>{value[f.key] ?? 'Not set'}</Text>
          {source[f.key] === 'app' && <Text style={s.tag}>team app</Text>}
        </View>
      ))}
      {!editing && !!shared?.updatedBy && <Text style={s.meta}>Updated by {shared.updatedBy}</Text>}
      {!editing && !canShare && <Text style={s.meta}>{auth.signedIn ? 'Details can be added for teams connected through TeamSnap, GameChanger or a calendar link.' : 'Sign in to add details for the team.'}</Text>}
      {!!error && !editing && <Text style={s.error}>{error}</Text>}

      {editing && (
        <View style={{ gap: 10 }}>
          <Text style={s.label}>Jersey</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {[...(event.homeAway ? [event.homeAway === 'home' ? 'Home' : 'Away'] : []), ...JERSEY_CHOICES].map((c) => (
              <Pressable key={c} onPress={() => setDraft((x) => ({ ...x, jersey: x.jersey === c ? '' : c }))} style={[s.chip, draft.jersey === c && s.chipOn]}
                accessibilityState={{ selected: draft.jersey === c }}>
                <Text style={[s.chipText, draft.jersey === c && { color: '#fff' }]}>{c}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {FIELDS.map((f) => (
            <TextInput key={f.key} value={draft[f.key] ?? ''} onChangeText={(v) => setDraft((x) => ({ ...x, [f.key]: v }))}
              placeholder={`${f.label}: ${f.placeholder}`} placeholderTextColor={C.faint} maxLength={f.key === 'rink' ? 60 : 40}
              style={s.input} accessibilityLabel={f.label} />
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={save} disabled={busy} style={[s.btn, { backgroundColor: C.accent }]} accessibilityRole="button">
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Save for the team</Text>}
            </Pressable>
            <Pressable onPress={() => setEditing(false)} style={[s.btn, { backgroundColor: C.accentSoft }]} accessibilityRole="button">
              <Text style={[s.btnText, { color: C.accent }]}>Cancel</Text>
            </Pressable>
          </View>
          <Text style={s.meta}>Everyone on the team using Benched Parents sees these.</Text>
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { fontWeight: '800', color: C.text, fontSize: 16 },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 },
  label: { fontSize: 14, color: C.sub, width: 96 },
  value: { flex: 1, fontSize: 15, color: C.text, fontWeight: '600' },
  tag: { fontSize: 11, color: C.sub, backgroundColor: C.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  meta: { fontSize: 12, color: C.sub },
  error: { fontSize: 13, color: C.danger },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
});
