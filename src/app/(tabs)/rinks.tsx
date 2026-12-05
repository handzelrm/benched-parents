import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Empty } from '../../components/ui';
import { StarsShow } from '../../components/Stars';
import { dayLabel, timeLabel } from '../../lib/dates';
import { RINK_CATEGORIES, rankRinks, rinkScore, rinkTip, summarizeRinks, type RinkCategory } from '../../lib/rinks';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

/** Every rink on the family's schedule, ranked by the parents' own ratings. */
export default function Rinks() {
  const d = useData();
  const [by, setBy] = useState<'overall' | RinkCategory>('overall');
  const all = useMemo(() => summarizeRinks(d.allEvents, d.rinkRatings), [d.allEvents, d.rinkRatings]);
  const keys = all.map((r) => r.key).join('|');
  useEffect(() => { if (keys) d.loadCommunityRatings(keys.split('|')); }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
  const rinks = useMemo(() => rankRinks(all, by, d.communityRatings), [all, by, d.communityRatings]);
  const rated = rinks.filter((r) => r.overall !== undefined).length;

  if (!rinks.length) {
    return (
      <View style={{ padding: 16 }}>
        <Empty icon="snow-outline" title="No rinks yet" body="Rinks show up here from the locations on your teams' schedules." />
      </View>
    );
  }

  return (
    <FlatList
      data={rinks}
      keyExtractor={(r) => r.key}
      contentContainerStyle={{ paddingBottom: 30 }}
      ListHeaderComponent={
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {[{ key: 'overall', label: 'Overall' } as const, ...RINK_CATEGORIES].map((c) => {
              const on = by === c.key;
              return (
                <Pressable key={c.key} onPress={() => setBy(c.key)} style={[s.chip, on && s.chipOn]} accessibilityState={{ selected: on }}>
                  <Text style={[s.chipText, on && { color: '#fff' }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={s.hint}>
            {rated ? `${rated} of ${rinks.length} rated by you · ` : ''}Tap a rink to rate it. Your stars are shared with other Benched Parents users; your notes stay on this phone.
          </Text>
        </View>
      }
      renderItem={({ item: r, index }) => {
        const c = d.communityRatings[r.key];
        const score = rinkScore(r, by, c);
        const mine = by === 'overall' ? r.overall : r.rating?.scores[by];
        const tip = rinkTip(r.rating ?? c);
        const who = r.nextVisit ? d.kidsForTeam(r.nextVisit.teamId).map((k) => k.name).join(' & ') : '';
        return (
          <Pressable onPress={() => router.push(`/rink/${encodeURIComponent(r.key)}`)} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
            <Text style={[s.rank, score === undefined && { color: C.faint }]}>{score === undefined ? '–' : index + 1}</Text>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.name} numberOfLines={1}>{r.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <StarsShow value={score} />
                {!!c?.parents && <Text style={s.meta}>{mine === undefined ? 'Parents' : 'You'} · {c.parents} parent{c.parents === 1 ? '' : 's'} rated</Text>}
              </View>
              {r.nextVisit && (
                <Text style={s.meta} numberOfLines={1}>
                  Next: {dayLabel(r.nextVisit.start)} {timeLabel(r.nextVisit.start)}{who ? ` · ${who}` : ''}
                </Text>
              )}
              {!r.nextVisit && r.visits > 0 && <Text style={s.meta}>{r.visits} recent visit{r.visits > 1 ? 's' : ''}</Text>}
              {tip && <Text style={s.tip} numberOfLines={2}>{tip}</Text>}
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.faint} />
          </Pressable>
        );
      }}
    />
  );
}

const s = StyleSheet.create({
  chips: { gap: 8, padding: 12 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipText: { color: C.text, fontWeight: '600' },
  hint: { color: C.sub, fontSize: 12, paddingHorizontal: 14, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rank: { width: 22, textAlign: 'center', fontSize: 18, fontWeight: '800', color: C.text },
  name: { fontSize: 16, fontWeight: '700', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  tip: { fontSize: 13, color: C.warn },
});
