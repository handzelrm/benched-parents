import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PROVIDER_LABEL, type ProviderId } from '../domain/types';
import { useData } from '../store/DataContext';
import { C } from '../theme';

/** Kid + source chips shared by Today, Schedule and Chats. The filter is global, so it follows you between tabs. */
export function FilterBar() {
  const { kids, teams, filter, setFilter } = useData();
  const sources = Array.from(new Set(teams.map((t) => t.provider))) as ProviderId[];
  if (kids.length < 2 && sources.length < 2) return null;

  const toggleKid = (id: string) =>
    setFilter((f) => ({ ...f, kidIds: f.kidIds.includes(id) ? f.kidIds.filter((k) => k !== id) : [...f.kidIds, id] }));
  const toggleSource = (s: ProviderId) =>
    setFilter((f) => ({ ...f, sources: f.sources.includes(s) ? f.sources.filter((x) => x !== s) : [...f.sources, s] }));
  const all = !filter.kidIds.length && !filter.sources.length;

  return (
    <View style={s.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
        <Chip label="Everyone" active={all} onPress={() => setFilter({ kidIds: [], sources: [] })} />
        {kids.map((k) => (
          <Chip key={k.id} label={k.name} color={k.color} active={filter.kidIds.includes(k.id)} onPress={() => toggleKid(k.id)} />
        ))}
        {sources.length > 1 && <View style={s.divider} />}
        {sources.length > 1 && sources.map((src) => (
          <Chip key={src} label={PROVIDER_LABEL[src]} active={filter.sources.includes(src)} onPress={() => toggleSource(src)} />
        ))}
      </ScrollView>
    </View>
  );
}

function Chip({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  const bg = active ? color ?? C.text : C.card;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}
      style={[s.chip, { backgroundColor: bg, borderColor: active ? bg : C.line }]}>
      {color && !active && <View style={[s.dot, { backgroundColor: color }]} />}
      <Text style={[s.label, { color: active ? '#fff' : C.text }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: C.bg },
  row: { paddingHorizontal: 12, paddingVertical: 10, gap: 8, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, borderWidth: 1 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  label: { fontSize: 14, fontWeight: '600' },
  divider: { width: 1, height: 22, backgroundColor: C.line, marginHorizontal: 4 },
});
