import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CarpoolPostCard } from '../../components/CarpoolPostCard';
import { ReportSheet, type ReportTarget } from '../../components/ReportSheet';
import { Button, Card, Empty } from '../../components/ui';
import { isOpen, matchesFor } from '../../lib/carpoolBoard';
import { eventShareKey } from '../../lib/familyShare';
import { useAuth } from '../../store/AuthContext';
import { useCarpoolBoard } from '../../store/useCarpoolBoard';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

/**
 * The carpool board: ride requests and seat offers from parents on your teams who use Benched Parents. Opened
 * from Today (all teams), a team (that team) or an event (that event).
 */
export default function CarpoolBoard() {
  const params = useLocalSearchParams<{ team?: string; event?: string }>();
  const d = useData();
  const auth = useAuth();
  const event = params.event ? d.allEvents.find((e) => e.id === params.event) : undefined;
  const startTeam = event?.teamId ?? params.team;
  const [teamId, setTeamId] = useState<string | undefined>(startTeam);
  const [openOnly, setOpenOnly] = useState(true);
  const [reporting, setReporting] = useState<ReportTarget>();
  const eventKey = event ? eventShareKey(event) : undefined;

  const teams = d.boardTeams;
  const keys = teamId ? teams.filter((t) => t.teamId === teamId).map((t) => t.key) : teams.map((t) => t.key);
  const board = useCarpoolBoard(keys, auth.signedIn && d.boardReady);
  const nameOf = (key: string) => teams.find((t) => t.key === key)?.name;

  const me = auth.session?.user.id;
  const shown = (board.posts ?? []).filter((p) =>
    (!eventKey || !p.eventKey || p.eventKey === eventKey) && (!openOnly || isOpen(p) || p.postedBy === me));

  const newPost = (kind: 'need' | 'offer') => router.push({
    pathname: '/carpool/new',
    params: { kind, ...(teamId ? { team: teamId } : {}), ...(event ? { event: event.id } : {}) },
  });

  if (!auth.signedIn) {
    return <Empty icon="car-outline" title="Sign in to use the carpool board" body="Posts are shared with parents on your teams who use Benched Parents." />;
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={board.loading} onRefresh={board.reload} />}>
      <Stack.Screen options={{ title: event ? 'Carpool · this event' : 'Carpool' }} />
      {event && (
        <Card>
          <Text style={s.h}>{d.teamById.get(event.teamId)?.name} · {event.title}</Text>
          <Text style={s.meta}>Showing posts for this event and general ones for the team.</Text>
          <Pressable onPress={() => router.setParams({ event: undefined as never })} accessibilityRole="button">
            <Text style={s.link}>See the whole team board</Text>
          </Pressable>
        </Card>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Need a ride" icon="hand-left-outline" onPress={() => newPost('need')} /></View>
        <View style={{ flex: 1 }}><Button title="Offer seats" kind="secondary" icon="car-outline" onPress={() => newPost('offer')} /></View>
      </View>

      {!event && teams.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {[{ teamId: undefined as string | undefined, name: 'All teams' }, ...teams].map((t) => {
            const on = teamId === t.teamId;
            return (
              <Pressable key={t.teamId ?? 'all'} onPress={() => setTeamId(t.teamId)} style={[s.chip, on && s.chipOn]} accessibilityState={{ selected: on }}>
                <Text style={[s.chipText, on && { color: '#fff' }]}>{t.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <Pressable onPress={() => setOpenOnly((v) => !v)} style={s.toggle} accessibilityRole="switch" accessibilityState={{ checked: openOnly }}>
        <Ionicons name={openOnly ? 'checkbox' : 'square-outline'} size={18} color={C.accent} />
        <Text style={s.meta}>Only open posts</Text>
      </Pressable>

      {!!board.error && <Card><Text style={{ color: C.danger }}>{board.error}</Text></Card>}
      {!keys.length && <Text style={s.meta}>Connect a team (Family tab) to use its carpool board.</Text>}
      {board.posts && !shown.length && !board.error && (
        <Empty icon="car-outline" title="Nothing on the board yet"
          body="Ask for a ride or offer seats. Parents on this team who use Benched Parents will see it." />
      )}
      {shown.map((p) => (
        <CarpoolPostCard key={p.id} post={p} me={auth.session?.user.id} teamName={nameOf(p.teamKey)} showEvent={!event || p.eventKey !== eventKey}
          matches={p.postedBy === auth.session?.user.id ? matchesFor(p, board.posts ?? []).length : undefined} onChanged={board.reload}
          contacts={board.contacts.filter((c) => c.postId === p.id)} onReport={setReporting} />
      ))}
      <ReportSheet key={reporting?.id ?? 'none'} target={reporting ?? null} onClose={() => setReporting(undefined)}
        onDone={() => { setReporting(undefined); board.reload(); }} />
      <Text style={s.foot}>
        Posts are seen only by Benched Parents users who have the same team connected. Share pickup details in your team chat.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '800', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  link: { color: C.accent, fontWeight: '700', paddingTop: 4 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipText: { color: C.text, fontWeight: '600' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  foot: { fontSize: 12, color: C.faint, textAlign: 'center', paddingHorizontal: 20 },
});
