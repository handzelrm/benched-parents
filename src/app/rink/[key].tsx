import { KeyboardScrollView } from '../../components/KeyboardScrollView';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '../../components/ui';
import { RinkWifiCard } from '../../components/RinkWifiCard';
import { StarsInput, StarsShow } from '../../components/Stars';
import { dayLabel, timeLabel } from '../../lib/dates';
import { communityLabel } from '../../lib/rinkShare';
import { RINK_CATEGORIES, rinkResolver, rinkTip, summarizeRinks } from '../../lib/rinks';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

export default function RinkScreen() {
  const { key: raw } = useLocalSearchParams<{ key: string }>();
  const key = decodeURIComponent(raw);
  const d = useData();
  const rink = useMemo(() => summarizeRinks(d.allEvents, d.rinkRatings).find((r) => r.key === key), [d.allEvents, d.rinkRatings, key]);
  const [notes, setNotes] = useState(d.rinkRatings[key]?.notes ?? '');
  useEffect(() => { d.loadCommunityRatings([key]); }, [key, d.rinkRatings[key]?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const community = d.communityRatings[key];
  if (!rink) return <Text style={{ padding: 20 }}>This rink isn't on your schedule anymore.</Text>;

  const scores = rink.rating?.scores ?? {};
  const now = new Date();
  const rinkOf = rinkResolver(d.allEvents, d.rinkRatings);
  const upcoming = d.allEvents
    .filter((e) => rinkOf(e.location) === key && new Date(e.start) >= now)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 5);
  const tip = rinkTip(rink.rating ?? community);
  const openMap = () => {
    const q = encodeURIComponent(rink.name);
    Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`);
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Stack.Screen options={{ title: rink.name }} />
      <Card>
        <Text style={s.title}>{rink.name}</Text>
        <StarsShow value={rink.overall ?? community?.overall} size={18} />
        <Text style={s.catHint}>
          {[rink.overall !== undefined ? `You: ${rink.overall.toFixed(1)}` : undefined,
            communityLabel(community) ? `Parents: ${communityLabel(community)}` : 'No other parents have rated it yet'].filter(Boolean).join(' · ')}
        </Text>
        {tip && <Text style={s.tip}>{tip}</Text>}
        <Pressable onPress={openMap} style={s.inline}>
          <Ionicons name="navigate-outline" size={16} color={C.accent} />
          <Text style={{ color: C.accent, fontWeight: '700' }}>Directions</Text>
        </Pressable>
      </Card>

      <RinkWifiCard rinkKey={key} rinkName={rink.name} />

      <Card>
        <Text style={s.h}>Your ratings</Text>
        <Text style={s.catHint}>Your stars count toward the average other Benched Parents users see.</Text>
        {RINK_CATEGORIES.map((c) => (
          <View key={c.key} style={s.cat}>
            <Ionicons name={c.icon} size={20} color={scores[c.key] ? C.text : C.faint} />
            <View style={{ flex: 1 }}>
              <Text style={s.catLabel}>{c.label}</Text>
              <Text style={s.catHint}>{c.hint}</Text>
              {community?.scores[c.key] !== undefined && (
                <Text style={s.avg}>Parents' average {community.scores[c.key]!.toFixed(1)}</Text>
              )}
            </View>
            <StarsInput label={c.label} value={scores[c.key]}
              onChange={(v) => d.rateRink(key, rink.name, { scores: { [c.key]: v } })} />
          </View>
        ))}
      </Card>

      <Card>
        <Text style={s.h}>Notes</Text>
        <Text style={s.catHint}>Only on this phone.</Text>
        <TextInput value={notes} onChangeText={setNotes} onEndEditing={() => d.rateRink(key, rink.name, { notes: notes.trim() })}
          onBlur={() => d.rateRink(key, rink.name, { notes: notes.trim() })}
          placeholder="Which entrance, where the good coffee is, which locker rooms are warm…" placeholderTextColor={C.faint}
          multiline style={s.notes} />
      </Card>

      {upcoming.length > 0 && (
        <Card>
          <Text style={s.h}>Coming up here</Text>
          {upcoming.map((e) => (
            <Pressable key={e.id} onPress={() => router.push(`/event/${encodeURIComponent(e.id)}`)} style={s.ev}>
              <View style={{ flex: 1 }}>
                <Text style={s.catLabel} numberOfLines={1}>{e.title}</Text>
                <Text style={s.catHint}>
                  {dayLabel(e.start)} {timeLabel(e.start)} · {[d.kidsForTeam(e.teamId).map((k) => k.name).join(' & '), d.teamById.get(e.teamId)?.name].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={C.faint} />
            </Pressable>
          ))}
        </Card>
      )}
    </KeyboardScrollView>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', color: C.text },
  tip: { color: C.warn, fontWeight: '600' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  h: { fontSize: 16, fontWeight: '800', color: C.text },
  cat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  catLabel: { fontSize: 15, fontWeight: '700', color: C.text },
  catHint: { fontSize: 12, color: C.sub },
  avg: { fontSize: 12, color: C.accent, fontWeight: '600' },
  notes: { borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, minHeight: 80, textAlignVertical: 'top', fontSize: 15, color: C.text },
  ev: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
});
