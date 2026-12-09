import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterBar } from '../../components/FilterBar';
import { Button, Card, Empty, EventRow, SectionTitle, ThreadRow } from '../../components/ui';
import { addDays, dayKey, dayLabel, startOfDay, timeLabel } from '../../lib/dates';
import { findConflicts } from '../../lib/conflicts';
import { CarpoolBoardLink, carpoolKey } from '../../components/CarpoolCard';
import { SupportLink } from '../../components/SupportCard';
import { UpdateBanner } from '../../components/UpdateBanner';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

export default function Today() {
  const d = useData();
  const upcoming = useMemo(() => {
    const now = new Date(), horizon = addDays(startOfDay(now), 3);
    return d.events.filter((e) => new Date(e.end ?? e.start) >= now && new Date(e.start) < horizon);
  }, [d.events]);
  const conflicts = useMemo(() => {
    const now = new Date();
    return findConflicts(d.events.filter((e) => new Date(e.start) >= now && new Date(e.start) < addDays(now, 14)));
  }, [d.events]);
  const unreadThreads = d.threads.filter((t) => d.unreadFor(t) > 0).slice(0, 4);

  if (d.ready && !d.accounts.length) {
    return (
      <View style={{ flex: 1 }}>
      <UpdateBanner />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Empty icon="football-outline" title="All your kids' teams in one place"
          body="Connect GameChanger and TeamSnap to see every schedule and team chat together — sorted by kid.">
          <Button title="Connect TeamSnap" icon="link-outline" onPress={() => router.push('/connect/teamsnap')} />
          <Button title="Add a GameChanger team" icon="link-outline" onPress={() => router.push('/connect/gamechanger')} />
          <Button title="Try it with sample data" kind="secondary" icon="sparkles-outline"
            onPress={() => d.addAccount('demo', 'Sample family', {})} />
        </Empty>
      </ScrollView>
      </View>
    );
  }

  const next = upcoming[0];
  const nextKids = next ? d.kidsForTeam(next.teamId).map((k) => k.name).join(' & ') : '';

  const nextPlan = next ? d.leavePlanFor(next) : undefined;
  return (
    <View style={{ flex: 1 }}>
      <UpdateBanner />
      <FilterBar />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={d.refreshing} onRefresh={() => d.refresh(undefined, true)} />}>
        {next && (
          <Pressable onPress={() => router.push(`/event/${encodeURIComponent(next.id)}`)} accessibilityRole="button"
            accessibilityHint="Opens the event" style={({ pressed }) => pressed && { opacity: 0.85 }}>
          <Card style={{ backgroundColor: C.text }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[s.nextLabel, { flex: 1 }]}>UP NEXT{nextKids ? ` · ${nextKids}` : ''}</Text>
              <Ionicons name="chevron-forward" size={18} color="#ffffff99" />
            </View>
            <Text style={s.nextTitle}>{d.teamById.get(next.teamId)?.name} · {next.title}</Text>
            <Text style={s.nextMeta}>
              {dayLabel(next.start)} at {timeLabel(next.start)}
              {next.arriveMinutesEarly ? ` · arrive ${next.arriveMinutesEarly} min early` : ''}
            </Text>
            {next.location && <Text style={s.nextMeta}><Ionicons name="location-outline" size={13} /> {next.location}</Text>}
            {!next.allDay && !!nextPlan && (
              <Text style={[s.nextMeta, { color: '#fff', fontWeight: '700' }]}>
                <Ionicons name="alarm-outline" size={13} /> Leave by {timeLabel(nextPlan.leaveAt.toISOString())} · arrive {timeLabel(nextPlan.arriveAt.toISOString())}
              </Text>
            )}
            {!!d.carpool[carpoolKey(next)] && <Text style={s.nextMeta}><Ionicons name="car-outline" size={13} /> {d.carpool[carpoolKey(next)]} driving</Text>}
          </Card>
          </Pressable>
        )}

        {Object.keys(d.errors).length > 0 && (
          <Card style={{ marginTop: 12, backgroundColor: '#FDECEC' }}>
            <Text style={{ color: C.danger, fontWeight: '700' }}>Some accounts didn't sync</Text>
            {Object.entries(d.errors).map(([id, msg]) => (
              <Text key={id} style={{ color: C.danger }}>{d.accounts.find((a) => a.id === id)?.label}: {msg}</Text>
            ))}
            {Object.keys(d.signedOut).filter((id) => d.accounts.find((a) => a.id === id)?.provider === 'teamsnap').map((id) => (
              <Button key={`re-${id}`} title="Sign in to TeamSnap again" kind="secondary"
                onPress={() => router.push(`/connect/teamsnap?reauth=${encodeURIComponent(id)}`)} />
            ))}
          </Card>
        )}

        {conflicts.pairs.length > 0 && (
          <Card style={{ marginTop: 12, backgroundColor: C.warnSoft }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Ionicons name="warning-outline" size={18} color={C.warn} />
              <Text style={{ color: C.warn, fontWeight: '800' }}>
                {conflicts.pairs.length} schedule overlap{conflicts.pairs.length > 1 ? 's' : ''} in the next 2 weeks
              </Text>
            </View>
            {conflicts.pairs.slice(0, 3).map(([a, b]) => (
              <Text key={a.id + b.id} style={{ color: C.text }}>
                {new Date(a.start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}:{' '}
                {kidName(d, a.teamId)} {timeLabel(a.start)} & {kidName(d, b.teamId)} {timeLabel(b.start)}
              </Text>
            ))}
          </Card>
        )}

        {unreadThreads.length > 0 && (
          <>
            <SectionTitle>Unread chats</SectionTitle>
            <View style={s.group}>
              {unreadThreads.map((t) => (
                <ThreadRow key={t.id} thread={t} team={d.teamById.get(t.teamId)} kids={d.kidsForTeam(t.teamId)}
                  unread={d.unreadFor(t)} onPress={() => router.push(`/chat/${encodeURIComponent(t.id)}`)} />
              ))}
            </View>
          </>
        )}

        {d.boardTeams.length > 0 && (
          <Card style={{ marginTop: 12 }}>
            <CarpoolBoardLink title="Carpool board" sub="Ask for a ride or offer seats to other team parents" divider={false} />
          </Card>
        )}

        <SectionTitle right={<Text style={s.link} onPress={() => router.navigate('/schedule')}>Full schedule</Text>}>
          Next 3 days
        </SectionTitle>
        {upcoming.length === 0 && <Text style={{ color: C.sub, paddingHorizontal: 4 }}>Nothing scheduled. Enjoy the break!</Text>}
        <View style={s.group}>
          {upcoming.map((e, i) => {
            const k = dayKey(e.start);
            const header = i === 0 || dayKey(upcoming[i - 1].start) !== k ? <Text key={k + 'h'} style={s.day}>{dayLabel(e.start)}</Text> : null;
            return [header, (
              <EventRow key={e.id} event={e} team={d.teamById.get(e.teamId)} kids={d.kidsForTeam(e.teamId)} driver={d.carpool[carpoolKey(e)]}
                conflict={conflicts.ids.has(e.id)} onPress={() => router.push(`/event/${encodeURIComponent(e.id)}`)} />
            )];
          })}
        </View>
        <SupportLink />
      </ScrollView>
    </View>
  );
}

function kidName(d: ReturnType<typeof useData>, teamId: string) {
  return d.kidsForTeam(teamId).map((k) => k.name).join('/') || d.teamById.get(teamId)?.name || 'Team';
}

const s = StyleSheet.create({
  nextLabel: { color: '#9FB3D1', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  nextTitle: { color: '#fff', fontSize: 19, fontWeight: '800' },
  nextMeta: { color: '#D5DCE6', fontSize: 14 },
  group: { borderRadius: 14, overflow: 'hidden', backgroundColor: C.card },
  day: { backgroundColor: C.bg, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6, fontSize: 13, fontWeight: '700', color: C.sub },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
});
