import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SportEvent } from '../domain/types';
import { eventShareKey } from '../lib/familyShare';
import { cleanItem, itemsFor, packedCount } from '../lib/gear';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Card } from './ui';

const KIND_NAME = { game: 'games', practice: 'practices', event: 'other events' } as const;

/** Event screen: tick off gear as it's packed. The list is per kind of event and can be edited. */
export function GearCard({ event }: { event: SportEvent }) {
  const d = useData();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState('');
  const key = eventShareKey(event) ?? event.id;
  const items = itemsFor(event, d.gearLists);
  const packed = d.gearPacked[key] ?? [];
  const n = packedCount(items, packed);
  const done = items.length > 0 && n === items.length;
  const fail = (e: unknown) => Alert.alert("Couldn't save that", e instanceof Error ? e.message : String(e));
  const list = d.gearLists[event.kind];
  const add = () => {
    const x = cleanItem(adding);
    if (x && !list.includes(x)) d.setGearList(event.kind, [...list, x]).catch(fail);
    setAdding('');
  };

  return (
    <Card>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.head} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Ionicons name={done ? 'checkmark-circle' : 'bag-handle-outline'} size={20} color={done ? C.ok : C.accent} />
        <Text style={[s.title, { flex: 1 }]}>{done ? 'All packed' : `Gear · ${n} of ${items.length} packed`}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.faint} />
      </Pressable>
      {open && !editing && (
        <>
          {items.map((item) => {
            const on = packed.includes(item);
            return (
              <Pressable key={item} onPress={() => d.togglePacked(key, item).catch(fail)} style={s.item} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? C.ok : C.faint} />
                <Text style={[s.itemText, on && s.done]}>{item}</Text>
              </Pressable>
            );
          })}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={s.link} onPress={() => setEditing(true)}>Edit list for {KIND_NAME[event.kind]}</Text>
            <Text style={s.meta}>{d.family ? 'Shared with your co-parent' : 'On this phone'}</Text>
          </View>
        </>
      )}
      {open && editing && (
        <>
          {list.map((item) => (
            <View key={item} style={s.item}>
              <Text style={[s.itemText, { flex: 1 }]}>{item}</Text>
              <Pressable onPress={() => d.setGearList(event.kind, list.filter((x) => x !== item)).catch(fail)} hitSlop={8} accessibilityLabel={`Remove ${item}`}>
                <Ionicons name="close-circle-outline" size={20} color={C.faint} />
              </Pressable>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={adding} onChangeText={setAdding} placeholder="Add an item" placeholderTextColor={C.faint} maxLength={40}
              style={s.input} onSubmitEditing={add} returnKeyType="done" accessibilityLabel="New gear item" />
            <Pressable onPress={add} style={s.addBtn} accessibilityRole="button"><Text style={{ color: '#fff', fontWeight: '700' }}>Add</Text></Pressable>
          </View>
          <Text style={s.link} onPress={() => setEditing(false)}>Done</Text>
        </>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontWeight: '700', color: C.text, fontSize: 15 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  itemText: { fontSize: 15, color: C.text },
  done: { color: C.sub, textDecorationLine: 'line-through' },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
  meta: { fontSize: 12, color: C.sub },
  input: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  addBtn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
});
