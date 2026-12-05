import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SportEvent } from '../domain/types';
import { SIGNUP_LISTS, signupSummary } from '../lib/teamExtras';
import { useSignups } from '../store/useSignups';
import { C } from '../theme';
import { Card } from './ui';

/** Event screen: kid snack and tailgate sign-ups at a glance; each opens its list. */
export function SignupCard({ event }: { event: SportEvent }) {
  const su = useSignups(event);
  if (!su.on) return null;
  return (
    <Card>
      <Text style={s.title}>Who's bringing what</Text>
      {SIGNUP_LISTS.map((l) => (
        <Pressable key={l.key} onPress={() => router.push({ pathname: '/signups', params: { event: event.id, list: l.key } })} style={s.row} accessibilityRole="button">
          <Ionicons name={l.icon as keyof typeof Ionicons.glyphMap} size={20} color={C.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{l.label}</Text>
            <Text style={s.meta} numberOfLines={1}>{su.error ? su.error : su.loaded ? signupSummary(su.rows, l.key) : 'Loading…'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </Pressable>
      ))}
    </Card>
  );
}

const s = StyleSheet.create({
  title: { fontWeight: '800', color: C.text, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  label: { fontWeight: '700', color: C.accent, fontSize: 15 },
  meta: { fontSize: 13, color: C.sub },
});
