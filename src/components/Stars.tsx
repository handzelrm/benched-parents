import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { C } from '../theme';

export const STAR = '#E8A400';

/** Read-only stars for a 1–5 score, with the number ("★★★★☆ 4.2"). */
export function StarsShow({ value, size = 14 }: { value?: number; size?: number }) {
  if (value === undefined) return <Text style={{ color: C.faint, fontSize: size - 1 }}>Not rated</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }} accessibilityLabel={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} size={size} color={STAR}
          name={value >= i - 0.25 ? 'star' : value >= i - 0.75 ? 'star-half' : 'star-outline'} />
      ))}
      <Text style={{ color: C.sub, fontSize: size - 1, fontWeight: '700', marginLeft: 4 }}>{value.toFixed(1)}</Text>
    </View>
  );
}

/** Tap a star to rate; tap the same star again to clear. */
export function StarsInput({ value, onChange, label }: { value?: number; onChange: (v: number | undefined) => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityRole="adjustable" accessibilityLabel={`${label}: ${value ?? 'not rated'}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} hitSlop={6} onPress={() => onChange(value === i ? undefined : i)} accessibilityLabel={`${label} ${i} star${i > 1 ? 's' : ''}`}>
          <Ionicons name={value !== undefined && value >= i ? 'star' : 'star-outline'} size={28} color={value !== undefined && value >= i ? STAR : C.faint} />
        </Pressable>
      ))}
    </View>
  );
}
