import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardScrollView } from '../../components/KeyboardScrollView';
import { Button, Card } from '../../components/ui';
import { boardError, createPost, DIRECTIONS, draftProblem, type Direction, type PostKind } from '../../lib/carpoolBoard';
import { dayLabel, timeLabel } from '../../lib/dates';
import { eventShareKey } from '../../lib/familyShare';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

const GENERAL = '_general';

/** Ask for a ride or offer seats, for one event or the team in general. */
export default function NewCarpoolPost() {
  const params = useLocalSearchParams<{ kind?: string; team?: string; event?: string }>();
  const d = useData();
  const startEvent = params.event ? d.allEvents.find((e) => e.id === params.event) : undefined;
  const [kind, setKind] = useState<PostKind>(params.kind === 'offer' ? 'offer' : 'need');
  const [teamId, setTeamId] = useState<string | undefined>(startEvent?.teamId ?? params.team ?? (d.boardTeams.length === 1 ? d.boardTeams[0].teamId : undefined));
  const [eventId, setEventId] = useState<string>(startEvent?.id ?? GENERAL);
  const [direction, setDirection] = useState<Direction>('round');
  const [seats, setSeats] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const team = d.boardTeams.find((t) => t.teamId === teamId);
  const events = useMemo(() => d.allEvents
    .filter((e) => e.teamId === teamId && new Date(e.start).getTime() >= now && eventShareKey(e))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 12), [d.allEvents, teamId, now]);
  const event = eventId === GENERAL ? undefined : d.allEvents.find((e) => e.id === eventId);
  const kids = teamId ? d.kidsForTeam(teamId).map((k) => k.name).join(' & ') : '';

  const draft = {
    teamKey: team?.key ?? '', kind, direction, seats, note,
    eventKey: event ? eventShareKey(event) : undefined, eventTitle: event?.title, eventStart: event?.start,
  };
  const problem = draftProblem(draft);
  const post = async () => {
    setBusy(true);
    try {
      await createPost(draft);
      router.back();
    } catch (e) {
      Alert.alert("Couldn't post", boardError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}>
      <Card>
        <View style={s.seg}>
          {(['need', 'offer'] as const).map((k) => (
            <Pressable key={k} onPress={() => setKind(k)} style={[s.segBtn, kind === k && s.segOn]} accessibilityState={{ selected: kind === k }}>
              <Ionicons name={k === 'need' ? 'hand-left-outline' : 'car-outline'} size={16} color={kind === k ? '#fff' : C.accent} />
              <Text style={[s.segText, kind === k && { color: '#fff' }]}>{k === 'need' ? 'I need a ride' : 'I have seats'}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {!startEvent && (
        <Card>
          <Text style={s.h}>Team</Text>
          <View style={s.chips}>
            {d.boardTeams.map((t) => (
              <Pressable key={t.teamId} onPress={() => { setTeamId(t.teamId); setEventId(GENERAL); }} style={[s.chip, teamId === t.teamId && s.chipOn]}
                accessibilityState={{ selected: teamId === t.teamId }}>
                <Text style={[s.chipText, teamId === t.teamId && { color: '#fff' }]}>{t.name}</Text>
              </Pressable>
            ))}
          </View>
          {!d.boardTeams.length && <Text style={s.meta}>Connect a team on the Family tab first.</Text>}
        </Card>
      )}

      {!!teamId && (
        <Card>
          <Text style={s.h}>For</Text>
          {startEvent ? (
            <Text style={s.row}>{startEvent.title} · {dayLabel(startEvent.start)} {timeLabel(startEvent.start)}</Text>
          ) : (
            <>
              <Option on={eventId === GENERAL} onPress={() => setEventId(GENERAL)} title="Any event (general)"
                sub={kind === 'need' ? 'Like "rides to Tuesday practices"' : 'Like "I drive to every home game"'} />
              {events.map((e) => (
                <Option key={e.id} on={eventId === e.id} onPress={() => setEventId(e.id)} title={e.title}
                  sub={`${dayLabel(e.start)} ${timeLabel(e.start)}${e.location ? ` · ${e.location.split(',')[0]}` : ''}`} />
              ))}
            </>
          )}
        </Card>
      )}

      <Card>
        <Text style={s.h}>Trip</Text>
        <View style={s.chips}>
          {DIRECTIONS.map((x) => (
            <Pressable key={x.key} onPress={() => setDirection(x.key)} style={[s.chip, direction === x.key && s.chipOn]} accessibilityState={{ selected: direction === x.key }}>
              <Text style={[s.chipText, direction === x.key && { color: '#fff' }]}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[s.h, { marginTop: 8 }]}>{kind === 'need' ? `Kids who need a ride${kids ? ` (${kids})` : ''}` : 'Seats for other kids'}</Text>
        <View style={s.stepper}>
          <Pressable onPress={() => setSeats((n) => Math.max(1, n - 1))} style={s.step} accessibilityLabel="Fewer"><Ionicons name="remove" size={20} color={C.accent} /></Pressable>
          <Text style={s.count}>{seats}</Text>
          <Pressable onPress={() => setSeats((n) => Math.min(8, n + 1))} style={s.step} accessibilityLabel="More"><Ionicons name="add" size={20} color={C.accent} /></Pressable>
        </View>
      </Card>

      <Card>
        <Text style={s.h}>Note (optional)</Text>
        <TextInput value={note} onChangeText={setNote} multiline maxLength={300} style={s.input} placeholderTextColor={C.faint}
          placeholder={kind === 'need' ? 'Running late from work, can pick up after…' : 'Leaving from Mt. Lebanon at 5:15, booster seat available…'} />
        <Text style={s.meta}>Seen by parents on this team who use Benched Parents. Don't include addresses or phone numbers; share those in your team chat.</Text>
      </Card>

      <Button title={busy ? 'Posting…' : 'Post to the carpool board'} disabled={busy || !!problem} onPress={post} />
      {!!problem && !!teamId && <Text style={[s.meta, { textAlign: 'center' }]}>{problem}</Text>}
    </KeyboardScrollView>
  );
}

function Option({ on, onPress, title, sub }: { on: boolean; onPress: () => void; title: string; sub: string }) {
  return (
    <Pressable onPress={onPress} style={s.option} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? C.accent : C.faint} />
      <View style={{ flex: 1 }}>
        <Text style={s.optTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.meta} numberOfLines={1}>{sub}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  h: { fontSize: 15, fontWeight: '800', color: C.text },
  meta: { fontSize: 12, color: C.sub },
  row: { fontSize: 15, color: C.text },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: C.accentSoft },
  segOn: { backgroundColor: C.accent },
  segText: { fontWeight: '700', color: C.accent },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  optTitle: { fontSize: 15, fontWeight: '600', color: C.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  step: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 22, fontWeight: '800', color: C.text, minWidth: 24, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, minHeight: 70, textAlignVertical: 'top', fontSize: 15, color: C.text },
});
