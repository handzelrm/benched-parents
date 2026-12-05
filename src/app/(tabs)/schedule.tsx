import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { FilterBar } from '../../components/FilterBar';
import { Empty, EventRow } from '../../components/ui';
import type { EventKind, SportEvent } from '../../domain/types';
import { addDays, dayKey, dayLabel, startOfDay } from '../../lib/dates';
import { findConflicts } from '../../lib/conflicts';
import { carpoolKey } from '../../components/CarpoolCard';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

const KINDS: { key: EventKind | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'game', label: 'Games' }, { key: 'practice', label: 'Practices' }, { key: 'event', label: 'Other' },
];

export default function Schedule() {
  const d = useData();
  const [kind, setKind] = useState<EventKind | 'all'>('all');
  const [showPast, setShowPast] = useState(false);

  const sections = useMemo(() => {
    const from = showPast ? addDays(startOfDay(new Date()), -14) : startOfDay(new Date());
    const list = d.events.filter((e) => new Date(e.start) >= from && (kind === 'all' || e.kind === kind));
    const map = new Map<string, SportEvent[]>();
    for (const e of list) {
      const k = dayKey(e.start);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.values()].map((data) => ({ title: dayLabel(data[0].start), data }));
  }, [d.events, kind, showPast]);

  const conflicts = useMemo(() => findConflicts(d.events), [d.events]);

  return (
    <View style={{ flex: 1 }}>
      <FilterBar />
      <View style={s.seg}>
        {KINDS.map((k) => (
          <Pressable key={k.key} onPress={() => setKind(k.key)} style={[s.segItem, kind === k.key && s.segActive]}>
            <Text style={[s.segText, kind === k.key && { color: C.text }]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        stickySectionHeadersEnabled
        refreshControl={<RefreshControl refreshing={d.refreshing} onRefresh={() => d.refresh(undefined, true)} />}
        ListHeaderComponent={
          <Pressable onPress={() => setShowPast((v) => !v)} style={{ padding: 10, alignItems: 'center' }}>
            <Text style={{ color: C.accent, fontWeight: '600' }}>{showPast ? 'Hide past events' : 'Show past 2 weeks'}</Text>
          </Pressable>
        }
        renderSectionHeader={({ section }) => <Text style={s.day}>{section.title}</Text>}
        renderItem={({ item }) => (
          <EventRow event={item} team={d.teamById.get(item.teamId)} kids={d.kidsForTeam(item.teamId)} driver={d.carpool[carpoolKey(item)]}
            conflict={conflicts.ids.has(item.id)} onPress={() => router.push(`/event/${encodeURIComponent(item.id)}`)} />
        )}
        ListEmptyComponent={<Empty icon="calendar-outline" title="No events" body="Nothing matches these filters." />}
        contentContainerStyle={{ paddingBottom: 40 }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  seg: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 4, backgroundColor: '#E6E9EE', borderRadius: 10, padding: 3 },
  segItem: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 8 },
  segActive: { backgroundColor: C.card },
  segText: { fontSize: 13, fontWeight: '700', color: C.sub },
  day: { backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, fontSize: 13, fontWeight: '800', color: C.sub },
});
