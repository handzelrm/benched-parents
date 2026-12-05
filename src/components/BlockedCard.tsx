import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadBlocked, safetyError, unblock, type Blocked } from '../lib/safety';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { Card, SectionTitle } from './ui';

/** Family tab: parents you've blocked, with Unblock. Hidden when there are none. */
export function BlockedCard() {
  const auth = useAuth();
  const [list, setList] = useState<Blocked[]>([]);
  const on = auth.enabled && auth.signedIn;
  const load = useCallback(() => { if (on) loadBlocked().then(setList, () => setList([])); }, [on]);
  useFocusEffect(load);
  if (!list.length) return null;

  const undo = (b: Blocked) => Alert.alert(`Unblock ${b.username ?? 'this parent'}?`, "You'll see each other's carpool posts and family profiles again.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Unblock', onPress: () => unblock(b.userId).then(load, (e) => Alert.alert("Couldn't unblock", safetyError(e))) },
  ]);

  return (
    <>
      <SectionTitle>Blocked parents</SectionTitle>
      <Card>
        {list.map((b) => (
          <View key={b.userId} style={s.row}>
            <Ionicons name="remove-circle-outline" size={18} color={C.sub} />
            <Text style={s.name}>{b.username ?? 'A parent'}</Text>
            <Pressable onPress={() => undo(b)} hitSlop={8} accessibilityRole="button"><Text style={s.link}>Unblock</Text></Pressable>
          </View>
        ))}
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  name: { flex: 1, fontSize: 15, color: C.text },
  link: { color: C.accent, fontWeight: '700' },
});
