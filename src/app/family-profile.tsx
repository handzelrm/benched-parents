import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import { Button, Card } from '../components/ui';
import {
  deleteProfile, linkPlayer, nameKey, PARENT_ROLES, profileError, profileProblem, saveProfile, suggestPlayers, unlinkPlayer,
  type FamilyKid, type FamilyParent, type FamilyProfile, type ProfileDraft,
} from '../lib/familyProfile';
import { useData } from '../store/DataContext';
import { useMyFamilyProfile } from '../store/useMyFamilyProfile';
import { C } from '../theme';

/** Create or edit your family profile, and link it to your players on each team. */
export default function FamilyProfileScreen() {
  const { profile, error, loaded, reload } = useMyFamilyProfile();
  if (!loaded) return <ActivityIndicator style={{ padding: 30 }} />;
  if (error && !profile) {
    return (
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={{ color: C.danger }}>{error}</Text>
        <Button title="Try again" kind="secondary" onPress={reload} />
      </View>
    );
  }
  return <Editor key={profile?.id ?? 'new'} profile={profile} reload={reload} />;
}

function Editor({ profile, reload }: { profile?: FamilyProfile; reload: () => Promise<void> }) {
  const d = useData();
  const start: ProfileDraft = profile
    ? { name: profile.name, parents: profile.parents, kids: profile.kids, note: profile.note ?? '' }
    : { name: '', parents: [{ name: '' }], kids: d.kids.map((k) => ({ name: k.name })), note: '' };
  const [draft, setDraft] = useState<ProfileDraft>(start);
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== saved;
  const problem = profileProblem(draft);

  const setParent = (i: number, p: Partial<FamilyParent>) => setDraft((x) => ({ ...x, parents: x.parents.map((y, j) => (j === i ? { ...y, ...p } : y)) }));
  const setKid = (i: number, p: Partial<FamilyKid>) => setDraft((x) => ({ ...x, kids: x.kids.map((y, j) => (j === i ? { ...y, ...p } : y)) }));

  const save = async () => {
    setBusy(true);
    try {
      await saveProfile(draft, profile?.id);
      setSaved(JSON.stringify(draft));
      await reload();
    } catch (e) {
      Alert.alert("Couldn't save", profileError(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = () => profile && Alert.alert('Delete your family profile?', 'Team parents will no longer see your family. This also removes it for your co-parent.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await deleteProfile(profile.id); router.back(); } catch (e) { Alert.alert("Couldn't delete it", profileError(e)); }
    } },
  ]);

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 60 }}>
      <Card>
        <Text style={s.h}>Family name</Text>
        <TextInput value={draft.name} onChangeText={(name) => setDraft((x) => ({ ...x, name }))} placeholder="The Riveras"
          placeholderTextColor={C.faint} maxLength={60} style={s.input} accessibilityLabel="Family name" />
      </Card>

      <Card>
        <Text style={s.h}>Parents & guardians</Text>
        {draft.parents.map((p, i) => (
          <View key={i} style={s.person}>
            <View style={s.inline}>
              <TextInput value={p.name} onChangeText={(name) => setParent(i, { name })} placeholder="First name" placeholderTextColor={C.faint}
                maxLength={40} style={[s.input, { flex: 1 }]} accessibilityLabel={`Parent ${i + 1} name`} />
              {draft.parents.length > 1 && (
                <Pressable onPress={() => setDraft((x) => ({ ...x, parents: x.parents.filter((_, j) => j !== i) }))} hitSlop={8} accessibilityLabel="Remove parent">
                  <Ionicons name="close-circle-outline" size={22} color={C.faint} />
                </Pressable>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {PARENT_ROLES.map((r) => (
                <Pressable key={r} onPress={() => setParent(i, { role: p.role === r ? undefined : r })} style={[s.chip, p.role === r && s.chipOn]}
                  accessibilityState={{ selected: p.role === r }}>
                  <Text style={[s.chipText, p.role === r && { color: '#fff' }]}>{r}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ))}
        {draft.parents.length < 6 && (
          <Pressable onPress={() => setDraft((x) => ({ ...x, parents: [...x.parents, { name: '' }] }))} style={s.inline} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={18} color={C.accent} /><Text style={s.action}>Add parent</Text>
          </Pressable>
        )}
      </Card>

      <Card>
        <Text style={s.h}>Kids</Text>
        <Text style={s.meta}>Players and their brothers and sisters. Teammates' parents see a player's siblings next to them.</Text>
        {draft.kids.map((k, i) => (
          <View key={i} style={s.inline}>
            <TextInput value={k.name} onChangeText={(name) => setKid(i, { name })} placeholder="First name" placeholderTextColor={C.faint}
              maxLength={40} style={[s.input, { flex: 1 }]} accessibilityLabel={`Kid ${i + 1} name`} />
            <TextInput value={k.note ?? ''} onChangeText={(note) => setKid(i, { note })} placeholder="e.g. 10U, age 6" placeholderTextColor={C.faint}
              maxLength={60} style={[s.input, { flex: 1 }]} accessibilityLabel={`Kid ${i + 1} note`} />
            <Pressable onPress={() => setDraft((x) => ({ ...x, kids: x.kids.filter((_, j) => j !== i) }))} hitSlop={8} accessibilityLabel="Remove kid">
              <Ionicons name="close-circle-outline" size={22} color={C.faint} />
            </Pressable>
          </View>
        ))}
        {draft.kids.length < 10 && (
          <Pressable onPress={() => setDraft((x) => ({ ...x, kids: [...x.kids, { name: '' }] }))} style={s.inline} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={18} color={C.accent} /><Text style={s.action}>Add kid</Text>
          </Pressable>
        )}
      </Card>

      <Card>
        <Text style={s.h}>Note (optional)</Text>
        <TextInput value={draft.note} onChangeText={(note) => setDraft((x) => ({ ...x, note }))} placeholder="Grandma Sue often does pickup"
          placeholderTextColor={C.faint} maxLength={200} multiline style={[s.input, { minHeight: 60, textAlignVertical: 'top' }]} accessibilityLabel="Note" />
        <Text style={s.meta}>Seen by parents on the teams you link below who use Benched Parents. First names are enough. Don't add phone numbers or addresses.</Text>
      </Card>

      {(dirty || !profile) && (
        <>
          <Button title={busy ? 'Saving…' : profile ? 'Save changes' : 'Create family profile'} disabled={busy || !!problem || (!dirty && !!profile)} onPress={save} />
          {!!problem && <Text style={[s.meta, { textAlign: 'center' }]}>{problem}</Text>}
        </>
      )}

      {profile && <Players profile={profile} reload={reload} />}
      {profile && <Button title="Delete family profile" kind="danger" onPress={remove} />}
      {!d.family && profile && <Text style={[s.meta, { textAlign: 'center' }]}>Share your family on the Family tab so your co-parent can edit this too.</Text>}
    </KeyboardScrollView>
  );
}

/** Which player(s) on each connected team this family belongs to. */
function Players({ profile, reload }: { profile: FamilyProfile; reload: () => Promise<void> }) {
  const d = useData();
  const withKids = (t: { teamId: string }) => d.kidsForTeam(t.teamId).length > 0;
  const teams = [...d.boardTeams.filter(withKids), ...d.boardTeams.filter((t) => !withKids(t))];
  const [picking, setPicking] = useState<string>();

  const unlink = (teamKey: string, playerKey: string, name: string) => Alert.alert(`Unlink ${name}?`, 'Parents on that team will no longer see your family next to them.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Unlink', style: 'destructive', onPress: async () => {
      try { await unlinkPlayer(profile.id, teamKey, playerKey); await reload(); } catch (e) { Alert.alert("Couldn't unlink", profileError(e)); }
    } },
  ]);

  return (
    <Card>
      <Text style={s.h}>Your players</Text>
      <Text style={s.meta}>Link your family to your kid on each team. Parents on that team see it on the team's roster.</Text>
      {!teams.length && <Text style={s.meta}>Connect a team on the Family tab first.</Text>}
      {teams.map((t) => {
        const links = profile.players.filter((p) => p.teamKey === t.key);
        return (
          <View key={t.key} style={s.team}>
            <Text style={s.teamName}>{t.name}</Text>
            {links.map((l) => (
              <View key={l.playerKey} style={s.inline}>
                <Ionicons name="person-outline" size={16} color={C.accent} />
                <Text style={[s.row, { flex: 1 }]}>{l.jersey ? `#${l.jersey} ` : ''}{l.playerName}</Text>
                <Pressable onPress={() => unlink(t.key, l.playerKey, l.playerName)} hitSlop={8} accessibilityLabel={`Unlink ${l.playerName}`}>
                  <Ionicons name="close-circle-outline" size={20} color={C.faint} />
                </Pressable>
              </View>
            ))}
            {picking === t.key ? (
              <PlayerPicker teamId={t.teamId} teamKey={t.key} profile={profile} onDone={async (changed) => { setPicking(undefined); if (changed) await reload(); }} />
            ) : (
              <Pressable onPress={() => setPicking(t.key)} style={s.inline} accessibilityRole="button">
                <Ionicons name="link-outline" size={16} color={C.accent} /><Text style={s.action}>{links.length ? 'Link another player' : 'Link your player'}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </Card>
  );
}

/** Pick the player from the team's roster, or type their name when the team has no roster. */
function PlayerPicker({ teamId, teamKey, profile, onDone }: { teamId: string; teamKey: string; profile: FamilyProfile; onDone: (changed: boolean) => void }) {
  const d = useData();
  const hasRoster = d.canLoadRoster(teamId);
  const roster = d.rosters[teamId];
  const [name, setName] = useState('');
  const [jersey, setJersey] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (hasRoster) d.loadRoster(teamId); }, [teamId, hasRoster]); // eslint-disable-line react-hooks/exhaustive-deps

  const kidNames = [...d.kidsForTeam(teamId).map((k) => k.name), ...profile.kids.map((k) => k.name)];
  const linked = new Set(profile.players.filter((p) => p.teamKey === teamKey).map((p) => p.playerKey));
  const players = roster && !roster.error ? suggestPlayers(roster.members, kidNames).filter((m) => !linked.has(m.id)) : [];

  const link = async (playerKey: string, playerName: string, j?: string) => {
    setBusy(true);
    try {
      await linkPlayer(profile.id, { teamKey, playerKey, playerName, jersey: j });
      onDone(true);
    } catch (e) {
      Alert.alert("Couldn't link that player", profileError(e));
      setBusy(false);
    }
  };

  return (
    <View style={s.picker}>
      {hasRoster && !roster && <ActivityIndicator />}
      {players.slice(0, 30).map((m) => (
        <Pressable key={m.id} disabled={busy} onPress={() => link(m.id, m.name, m.jersey)} style={s.pick} accessibilityRole="button">
          <Text style={s.jersey}>{m.jersey ? `#${m.jersey}` : '–'}</Text>
          <Text style={[s.row, { flex: 1 }]}>{m.name}</Text>
          <Ionicons name="add-circle-outline" size={20} color={C.accent} />
        </Pressable>
      ))}
      {(!hasRoster || !!roster?.error) && (
        <>
          <Text style={s.meta}>{roster?.error ? "Couldn't load the roster. " : 'This team has no roster in Benched Parents. '}Type your player's name as the team knows it.</Text>
          <View style={s.inline}>
            <TextInput value={name} onChangeText={setName} placeholder="Player name" placeholderTextColor={C.faint} maxLength={80} style={[s.input, { flex: 3 }]} accessibilityLabel="Player name" />
            <TextInput value={jersey} onChangeText={setJersey} placeholder="#" placeholderTextColor={C.faint} maxLength={4} keyboardType="number-pad" style={[s.input, { flex: 1 }]} accessibilityLabel="Jersey number" />
          </View>
          <Button title={busy ? 'Linking…' : 'Link player'} disabled={busy || !name.trim()} onPress={() => link(nameKey(name), name.trim(), jersey.trim() || undefined)} />
        </>
      )}
      <Pressable onPress={() => onDone(false)} style={{ alignSelf: 'flex-start' }} accessibilityRole="button"><Text style={[s.action, { color: C.sub }]}>Cancel</Text></Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  h: { fontSize: 15, fontWeight: '800', color: C.text },
  meta: { fontSize: 12, color: C.sub },
  row: { fontSize: 15, color: C.text },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  person: { gap: 6, paddingBottom: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600', fontSize: 13 },
  action: { color: C.accent, fontWeight: '700', fontSize: 14 },
  team: { gap: 6, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  teamName: { fontSize: 14, fontWeight: '700', color: C.text },
  picker: { gap: 6, padding: 8, borderRadius: 10, backgroundColor: C.bg },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  jersey: { width: 34, color: C.sub, fontWeight: '700' },
});
