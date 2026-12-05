import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { parentsLine, kidsLine } from '../lib/familyProfile';
import { useAuth } from '../store/AuthContext';
import { useMyFamilyProfile } from '../store/useMyFamilyProfile';
import { C } from '../theme';
import { Card, SectionTitle } from './ui';

/** Family tab: your family profile (parents, kids, which players they belong to) at a glance. */
export function FamilyProfileCard() {
  const auth = useAuth();
  if (!auth.enabled || !auth.signedIn) return null;
  return <Inner />;
}

function Inner() {
  const { profile, error, loaded } = useMyFamilyProfile();
  return (
    <>
      <SectionTitle>Family profile</SectionTitle>
      <Card>
        <Pressable onPress={() => router.push('/family-profile')} style={s.row} accessibilityRole="button">
          <Ionicons name="people-circle-outline" size={28} color={C.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            {profile ? (
              <>
                <Text style={s.title}>{profile.name}</Text>
                <Text style={s.meta} numberOfLines={1}>Parents: {parentsLine(profile.parents)}</Text>
                {profile.kids.length > 0 && <Text style={s.meta} numberOfLines={1}>Kids: {kidsLine(profile.kids)}</Text>}
                <Text style={s.meta}>
                  {profile.players.length
                    ? `Linked to ${profile.players.map((p) => p.playerName).filter((n, i, a) => a.indexOf(n) === i).join(', ')}`
                    : 'Not linked to a player yet'}
                </Text>
              </>
            ) : (
              <>
                <Text style={s.title}>{loaded ? 'Create your family profile' : 'Family profile'}</Text>
                <Text style={s.meta}>Add parents and kids and link them to your player, so other team parents know who's who.</Text>
              </>
            )}
            {!!error && <Text style={{ color: C.danger, fontSize: 13 }}>{error}</Text>}
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </Pressable>
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '700', color: C.text },
  meta: { fontSize: 13, color: C.sub },
});
