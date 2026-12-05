import { KeyboardScrollView } from '../components/KeyboardScrollView';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, SourceTag } from '../components/ui';
import { useData } from '../store/DataContext';
import { C } from '../theme';

/** Start a new TeamSnap Message board topic. Posts are visible on the board; nobody is texted or emailed. */
export default function Compose() {
  const d = useData();
  const { teamId: initialTeam } = useLocalSearchParams<{ teamId?: string }>();
  const [teamId, setTeamId] = useState(initialTeam ?? (d.composeTeams.length === 1 ? d.composeTeams[0].id : ''));
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ready = teamId && title.trim() && text.trim() && !busy;

  const post = async () => {
    setBusy(true); setErr('');
    try {
      const id = await d.createThread(teamId, title.trim(), text.trim());
      router.replace(`/chat/${encodeURIComponent(id)}`);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
      setBusy(false);
    }
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Card>
        <Text style={s.label}>Team</Text>
        <View style={{ gap: 8 }}>
          {d.composeTeams.map((t) => {
            const on = teamId === t.id;
            const kids = d.kidsForTeam(t.id);
            return (
              <Pressable key={t.id} onPress={() => setTeamId(t.id)}
                style={[s.team, { borderColor: on ? C.accent : C.line, backgroundColor: on ? C.accentSoft : C.card }]}>
                <View style={[s.dot, { backgroundColor: kids[0]?.color ?? C.faint }]} />
                <Text style={s.teamName} numberOfLines={1}>{t.name}</Text>
                {kids.length > 0 && <Text style={s.meta}>{kids.map((k) => k.name).join(', ')}</Text>}
                <SourceTag source={t.provider} />
              </Pressable>
            );
          })}
          {!d.composeTeams.length && <Text style={s.meta}>Connect TeamSnap by signing in to post on a team's Message board.</Text>}
        </View>

        <Text style={s.label}>Topic</Text>
        <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="e.g. Carpool for Saturday" placeholderTextColor={C.faint} maxLength={120} />

        <Text style={s.label}>Message</Text>
        <TextInput style={[s.input, { minHeight: 110, textAlignVertical: 'top', paddingTop: 10 }]} value={text} onChangeText={setText}
          placeholder="Write your post" placeholderTextColor={C.faint} multiline />

        <Text style={s.note}>Posts to the team's TeamSnap Message board, where the team can see it. It doesn't send a text or email.</Text>
        {!!err && <Text style={{ color: C.danger }}>{err}</Text>}
        <Button title={busy ? 'Posting…' : 'Post'} icon="send-outline" disabled={!ready} onPress={post} />
      </Card>
    </KeyboardScrollView>
  );
}

const s = StyleSheet.create({
  label: { fontWeight: '700', color: C.text, marginTop: 6 },
  team: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  teamName: { flex: 1, fontSize: 15, fontWeight: '600', color: C.text },
  meta: { fontSize: 12, color: C.sub },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 16, color: C.text },
  note: { color: C.sub, fontSize: 13, lineHeight: 18 },
});
