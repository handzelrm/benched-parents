import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { familiesByPlayer, loadTeamFamilies, parentsLine, profileError, siblingsFor, kidsLine, type FamilyProfile, type PlayerLink } from '../lib/familyProfile';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import type { ReportTarget } from './ReportSheet';
import { Card } from './ui';

/** Families linked to players on this team, reloaded whenever the team screen comes into view. */
export function useTeamFamilies(teamKey: string | undefined) {
  const auth = useAuth();
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [error, setError] = useState<string>();
  const on = !!teamKey && auth.enabled && auth.signedIn;
  const load = useCallback(() => {
    if (!on || !teamKey) return;
    let live = true;
    loadTeamFamilies(teamKey)
      .then((p) => { if (live) { setProfiles(p); setError(undefined); } })
      .catch((e) => { if (live) setError(profileError(e)); });
    return () => { live = false; };
  }, [on, teamKey]);
  useFocusEffect(load);
  return { profiles, error, reload: () => { load(); } };
}

/** One family, as seen next to their player: parents, the player's siblings, note. */
export function FamilyLines({ family, playerName, compact, onReport }: {
  family: FamilyProfile; playerName: string; compact?: boolean; onReport?: (t: ReportTarget) => void;
}) {
  const sibs = siblingsFor(family, playerName);
  if (compact) {
    return <Text style={s.compact} numberOfLines={1}>Family: {parentsLine(family.parents)}{sibs.length ? ` · sibs ${sibs.map((k) => k.name).join(', ')}` : ''}</Text>;
  }
  return (
    <View style={s.family}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[s.famName, { flex: 1 }]}>{family.name}</Text>
        {onReport && (
          <Pressable onPress={() => onReport({ kind: 'family_profile', id: family.id, userId: family.owner, username: family.name, what: `${family.name}'s profile` })}
            hitSlop={10} accessibilityLabel={`Report or block ${family.name}`}>
            <Ionicons name="flag-outline" size={15} color={C.faint} />
          </Pressable>
        )}
      </View>
      <Text style={s.line}><Text style={s.label}>Parents: </Text>{parentsLine(family.parents)}</Text>
      {sibs.length > 0 && <Text style={s.line}><Text style={s.label}>Siblings: </Text>{kidsLine(sibs)}</Text>}
      {!!family.note && <Text style={s.note}>{family.note}</Text>}
    </View>
  );
}

/**
 * The team's families by player. With a roster, only the players it doesn't list (the roster rows
 * show the rest); without one (GameChanger, calendar feeds), everyone.
 */
export function TeamFamiliesCard({ teamKey, profiles, error, isOnRoster, reportFor }: {
  teamKey: string; profiles: FamilyProfile[]; error?: string; isOnRoster: (l: PlayerLink) => boolean;
  reportFor: (f: FamilyProfile) => ((t: ReportTarget) => void) | undefined;
}) {
  const rows = familiesByPlayer(profiles, teamKey).filter((r) => !isOnRoster(r.link));
  const any = profiles.some((f) => f.players.some((l) => l.teamKey === teamKey));
  return (
    <Card>
      <View style={s.head}>
        <Ionicons name="home-outline" size={18} color={C.text} />
        <Text style={[s.h, { flex: 1 }]}>Families</Text>
        <Text style={s.link} onPress={() => router.push('/family-profile')}>Your family</Text>
      </View>
      {!!error && <Text style={{ color: C.danger, fontSize: 13 }}>{error}</Text>}
      {!error && !any && <Text style={s.meta}>No families linked yet. Add yours so other parents know who's who.</Text>}
      {!error && any && !rows.length && <Text style={s.meta}>Families show on the roster above. Tap a player for details.</Text>}
      {rows.map((r) => (
        <View key={r.link.playerKey} style={s.player}>
          <Text style={s.playerName}>{r.link.jersey ? `#${r.link.jersey} ` : ''}{r.link.playerName}</Text>
          {r.families.map((f) => <FamilyLines key={f.id} family={f} playerName={r.link.playerName} onReport={reportFor(f)} />)}
        </View>
      ))}
      <Text style={s.meta}>Only Benched Parents users with this team connected see these.</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h: { fontSize: 16, fontWeight: '800', color: C.text },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
  meta: { fontSize: 12, color: C.sub },
  compact: { fontSize: 12, color: C.accent },
  player: { gap: 4, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  playerName: { fontSize: 15, fontWeight: '700', color: C.text },
  family: { gap: 2 },
  famName: { fontSize: 14, fontWeight: '700', color: C.text },
  line: { fontSize: 14, color: C.text },
  label: { color: C.sub },
  note: { fontSize: 13, color: C.sub, fontStyle: 'italic' },
});
