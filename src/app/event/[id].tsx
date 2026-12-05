import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, KidNames, SourceTag } from '../../components/ui';
import type { Rsvp } from '../../domain/types';
import { addMinutes, dayLabel, timeLabel, timeRange } from '../../lib/dates';
import { overall, rinkResolver, rinkTip } from '../../lib/rinks';
import { StarsShow } from '../../components/Stars';
import { CarpoolCard } from '../../components/CarpoolCard';
import { GameDetailsCard } from '../../components/GameDetailsCard';
import { GearCard } from '../../components/GearCard';
import { LeaveCard } from '../../components/LeaveCard';
import { SignupCard } from '../../components/SignupCard';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

const RSVP_OPTS: { key: Rsvp; label: string; color: string }[] = [
  { key: 'yes', label: 'Going', color: C.ok }, { key: 'maybe', label: 'Maybe', color: C.warn }, { key: 'no', label: "Can't go", color: C.danger },
];

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData();
  const ev = d.allEvents.find((e) => e.id === decodeURIComponent(id));
  const [err, setErr] = useState('');
  const [openedAt] = useState(() => Date.now());
  if (!ev) return <Text style={{ padding: 20 }}>This event is no longer on the schedule.</Text>;

  const team = d.teamById.get(ev.teamId);
  const kids = d.kidsForTeam(ev.teamId);
  const teamThread = d.threads.find((t) => t.teamId === ev.teamId);
  const rink = rinkResolver(d.allEvents, d.rinkRatings)(ev.location);
  const rinkRating = rink ? d.rinkRatings[rink] : undefined;
  const parents = rink ? d.communityRatings[rink] : undefined;
  const openMap = () => {
    const q = encodeURIComponent(ev.location!);
    Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Stack.Screen options={{ title: ev.kind === 'game' ? 'Game' : ev.kind === 'practice' ? 'Practice' : 'Event' }} />
      <Card>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <KidNames kids={kids} />
          <SourceTag source={ev.provider} long />
        </View>
        <Text style={s.team}>{team?.name}</Text>
        <Text style={s.title}>{ev.title}</Text>
        <Row icon="calendar-outline" text={dayLabel(ev.start)} />
        <Row icon="time-outline" text={timeRange(ev.start, ev.end, ev.allDay)} />
        {!!ev.arriveMinutesEarly && !ev.allDay && (
          <Row icon="alarm-outline" text={`Arrive by ${timeLabel(addMinutes(new Date(ev.start), -ev.arriveMinutesEarly).toISOString())}`} />
        )}
        {ev.homeAway && <Row icon="flag-outline" text={ev.homeAway === 'home' ? 'Home game' : 'Away game'} />}
        {ev.location && (
          <Pressable onPress={openMap}><Row icon="location-outline" text={ev.location} link /></Pressable>
        )}
        {ev.notes && <Text style={s.notes}>{ev.notes}</Text>}
      </Card>

      <GameDetailsCard event={ev} />

      {ev.canRsvp && (
        <Card>
          <Text style={s.label}>Availability{kids.length ? ` for ${kids.map((k) => k.name).join(' & ')}` : ''}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RSVP_OPTS.map((o) => {
              const on = ev.rsvp === o.key;
              return (
                <Pressable key={o.key} style={[s.rsvp, { borderColor: o.color, backgroundColor: on ? o.color : 'transparent' }]}
                  onPress={() => { setErr(''); d.setRsvp(ev.id, o.key).catch((e) => setErr(String(e.message ?? e))); }}>
                  <Text style={{ color: on ? '#fff' : o.color, fontWeight: '800' }}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {!!err && <Text style={{ color: C.danger }}>{err}</Text>}
        </Card>
      )}

      {new Date(ev.start).getTime() > openedAt && !ev.allDay && <LeaveCard event={ev} />}
      {new Date(ev.end ?? ev.start).getTime() >= openedAt - 3 * 3600_000 && <GearCard event={ev} />}
      {new Date(ev.end ?? ev.start).getTime() >= openedAt - 3 * 3600_000 && <SignupCard event={ev} />}
      {new Date(ev.end ?? ev.start).getTime() >= openedAt - 3 * 3600_000 && <CarpoolCard event={ev} />}

      {!!rink && (
        <Pressable onPress={() => router.push(`/rink/${encodeURIComponent(rink)}`)} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="snow-outline" size={20} color={C.accent} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: C.text, fontWeight: '700' }}>{rinkRating ? 'Rink rating' : parents?.parents ? `Rink rating · ${parents.parents} parent${parents.parents === 1 ? '' : 's'}` : 'Rate this rink'}</Text>
              {rinkRating || parents?.overall !== undefined
                ? <StarsShow value={overall(rinkRating) ?? parents?.overall} />
                : <Text style={{ color: C.sub, fontSize: 13 }}>Bathrooms, food, coffee, warm stands…</Text>}
              {!!rinkTip(rinkRating ?? parents) && <Text style={{ color: C.warn, fontSize: 13 }}>{rinkTip(rinkRating ?? parents)}</Text>}
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.faint} />
          </Card>
        </Pressable>
      )}

      {team && (
        <Pressable onPress={() => router.push(`/team/${encodeURIComponent(team.id)}`)} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="people-outline" size={20} color={C.accent} />
            <Text style={{ flex: 1, color: C.accent, fontWeight: '700' }}>{team.name} roster & stats</Text>
            <Ionicons name="chevron-forward" size={18} color={C.faint} />
          </Card>
        </Pressable>
      )}

      {teamThread && (
        <Pressable onPress={() => router.push(`/chat/${encodeURIComponent(teamThread.id)}`)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="chatbubbles-outline" size={20} color={C.accent} />
            <Text style={{ flex: 1, color: C.accent, fontWeight: '700' }}>Message {teamThread.title}</Text>
            <Ionicons name="chevron-forward" size={18} color={C.faint} />
          </Card>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Row({ icon, text, link }: { icon: keyof typeof Ionicons.glyphMap; text: string; link?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <Ionicons name={icon} size={18} color={C.sub} />
      <Text style={{ fontSize: 15, color: link ? C.accent : C.text, flex: 1 }}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  team: { color: C.sub, fontWeight: '700', marginTop: 4 },
  title: { fontSize: 24, fontWeight: '800', color: C.text, marginBottom: 4 },
  notes: { color: C.text, backgroundColor: C.bg, borderRadius: 10, padding: 10, marginTop: 4, lineHeight: 20 },
  label: { fontWeight: '700', color: C.text },
  rsvp: { flex: 1, borderWidth: 1.5, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
});
