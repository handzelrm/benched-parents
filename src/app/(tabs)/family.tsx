import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { AccountCard } from '../../components/AccountCard';
import { CalendarCard } from '../../components/CalendarCard';
import { BlockedCard } from '../../components/BlockedCard';
import { FamilyProfileCard } from '../../components/FamilyProfileCard';
import { FamilyShareCard } from '../../components/FamilyShareCard';
import { LeaveByCard } from '../../components/LeaveByCard';
import { Button, Card, SectionTitle, SourceTag } from '../../components/ui';
import { PROVIDER_LABEL, type Team } from '../../domain/types';
import { getAlertPrefs, setAlertPref, type AlertKind, type AlertPrefs } from '../../background/scheduleWatch';
import * as Notifications from 'expo-notifications';
import { useData } from '../../store/DataContext';
import { C, KID_COLORS } from '../../theme';
import { askNotificationAccess } from '../../lib/notificationAccess';
import { SupportCard } from '../../components/SupportCard';

function confirm(title: string, msg: string, onYes: () => void) {
  if (Platform.OS === 'web') { if (globalThis.confirm?.(`${title}\n${msg}`)) onYes(); return; }
  Alert.alert(title, msg, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: onYes }]);
}

const ALERT_ROWS: { kind: AlertKind; title: string; body: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { kind: 'enabled', title: 'Schedule changes', icon: 'notifications-outline',
    body: 'New, moved, relocated or cancelled events in the next 3 weeks, checked in the background about every 30 minutes' },
  { kind: 'rsvp', title: 'RSVP reminders', icon: 'hand-left-outline',
    body: "Once per TeamSnap event you haven't answered, 5 days before it" },
  { kind: 'weekly', title: 'Weekly summary', icon: 'calendar-outline',
    body: "Sunday evening: each kid's games and practices for the week ahead, overlaps and open RSVPs" },
  { kind: 'carpool', title: 'Carpool board', icon: 'car-outline',
    body: 'New ride requests and seat offers on your teams, and answers to your own posts' },
];

export default function Family() {
  const d = useData();
  const [alerts, setAlerts] = useState<AlertPrefs>({ enabled: false, rsvp: false, weekly: false, carpool: false });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Promise.all([getAlertPrefs(), Notifications.getPermissionsAsync()])
      .then(([p, perm]) => setAlerts(perm.granted ? p : { enabled: false, rsvp: false, weekly: false, carpool: false })).catch(() => {});
  }, []);
  const toggleAlert = async (kind: AlertKind, on: boolean) => {
    setAlerts((a) => ({ ...a, [kind]: on }));
    const ok = await setAlertPref(kind, on).catch(() => false);
    if (on && !ok) {
      setAlerts((a) => ({ ...a, [kind]: false }));
      Alert.alert('Notifications are off', 'Allow notifications for Benched Parents in Android settings to get alerts.');
    }
  };
  const [name, setName] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const activeTeams = d.teams.filter((t) => !d.inactiveTeams.has(t.id));
  const inactiveTeams = d.teams.filter((t) => d.inactiveTeams.has(t.id));

  const add = () => { if (name.trim()) { d.addKid(name.trim()); setName(''); } };

  /** For an inactive team the switch means "keep showing anyway"; otherwise it's the manual hide. */
  const renderTeam = (t: Team, inactive: boolean) => {
    const assigned = d.kidsForTeam(t.id).map((k) => k.id);
    const hidden = inactive ? !d.shownTeams.includes(t.id) : d.hiddenTeams.includes(t.id);
    return (
      <Card key={t.id} style={{ marginBottom: 8, opacity: hidden ? 0.55 : 1 }}>
        <View style={s.teamHead}>
          <Pressable style={{ flex: 1, gap: 2 }} onPress={() => router.push(`/team/${encodeURIComponent(t.id)}`)} accessibilityRole="button"
            accessibilityHint="Opens the roster and stats links">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={s.teamName}>{t.name}</Text>
              <Ionicons name="chevron-forward" size={16} color={C.faint} />
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <SourceTag source={t.provider} long />
              {t.sport && <Text style={s.meta}>{t.sport}</Text>}
            </View>
          </Pressable>
          <Text style={s.meta}>Show</Text>
          <Switch value={!hidden} onValueChange={() => (inactive ? d.toggleTeamShown(t.id) : d.toggleTeamHidden(t.id))} />
        </View>
        <View style={s.kidPicker}>
          {d.kids.map((k) => {
            const on = assigned.includes(k.id);
            return (
              <Pressable key={k.id} onPress={() => d.toggleTeamKid(t.id, k.id)}
                style={[s.kidChip, { borderColor: k.color, backgroundColor: on ? k.color : 'transparent' }]}>
                <Text style={{ color: on ? '#fff' : k.color, fontWeight: '700' }}>{k.name}</Text>
              </Pressable>
            );
          })}
          {!d.kids.length && <Text style={s.hint}>Add a kid above to assign this team.</Text>}
        </View>
      </Card>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <AccountCard />
      <SupportCard />
      <FamilyShareCard />
      <FamilyProfileCard />
      <BlockedCard />
      <SectionTitle>Kids</SectionTitle>
      <Card>
        {d.kids.map((k) => (
          <View key={k.id} style={s.kidRow}>
            <Pressable accessibilityLabel={`Change ${k.name}'s colour`}
              onPress={() => d.updateKid(k.id, { color: KID_COLORS[(KID_COLORS.indexOf(k.color) + 1) % KID_COLORS.length] })}
              style={[s.swatch, { backgroundColor: k.color }]} />
            <Text style={s.kidName}>{k.name}</Text>
            <Text style={s.meta}>{activeTeams.filter((t) => d.kidsForTeam(t.id).some((x) => x.id === k.id)).length} active teams</Text>
            <Pressable onPress={() => confirm(`Remove ${k.name}?`, 'Their teams stay connected but become unassigned.', () => d.removeKid(k.id))} hitSlop={10}>
              <Ionicons name="trash-outline" size={18} color={C.faint} />
            </Pressable>
          </View>
        ))}
        <View style={s.addRow}>
          <TextInput value={name} onChangeText={setName} placeholder="Add a kid's name" placeholderTextColor={C.faint}
            style={s.input} onSubmitEditing={add} returnKeyType="done" />
          <Button title="Add" onPress={add} disabled={!name.trim()} />
        </View>
        <Text style={s.hint}>Tap a colour dot to change it.</Text>
      </Card>

      <SectionTitle>Teams</SectionTitle>
      {d.teams.length === 0 && <Text style={s.hint}>Connect an account below to bring in teams.</Text>}
      {activeTeams.map((t) => renderTeam(t, false))}

      {inactiveTeams.length > 0 && (
        <>
          <Pressable onPress={() => setShowInactive((v) => !v)} style={s.inactiveHead} accessibilityRole="button">
            <Ionicons name={showInactive ? 'chevron-down' : 'chevron-forward'} size={18} color={C.sub} />
            <View style={{ flex: 1 }}>
              <Text style={s.inactiveTitle}>Inactive teams ({inactiveTeams.length})</Text>
              <Text style={s.hint}>
                Hidden automatically: nothing scheduled and no messages in the last 3 months. A team comes back on its own
                when a new schedule or message appears, or turn on Show to keep it visible.
              </Text>
            </View>
          </Pressable>
          {showInactive && inactiveTeams.map((t) => renderTeam(t, true))}
        </>
      )}

      <SectionTitle>Connected accounts</SectionTitle>
      <Card>
        {d.accounts.map((a) => (
          <View key={a.id} style={s.kidRow}>
            <Ionicons name={d.errors[a.id] ? 'alert-circle' : 'checkmark-circle'} size={20} color={d.errors[a.id] ? C.danger : C.ok} />
            <View style={{ flex: 1 }}>
              <Text style={s.kidName}>{a.label}</Text>
              <Text style={s.meta}>
                {PROVIDER_LABEL[a.provider]}{a.config.mode === 'feed' || a.provider === 'gamechanger' || a.provider === 'ics' ? ' · calendar link' : ''}
                {a.provider === 'teamsnap' && a.config.mode === 'api' ? signInNote(a.config.renews, d.signInUntil[a.id], !!d.signedOut[a.id]) : ''}
                {d.errors[a.id] ? ` · ${d.errors[a.id]}` : ''}
              </Text>
            </View>
            {d.signedOut[a.id] && a.provider === 'teamsnap' && (
              <Pressable onPress={() => router.push(`/connect/teamsnap?reauth=${encodeURIComponent(a.id)}`)} hitSlop={10} accessibilityRole="button">
                <Text style={{ color: C.accent, fontWeight: '700' }}>Sign in again</Text>
              </Pressable>
            )}
            <Pressable onPress={() => confirm(`Disconnect ${a.label}?`, 'Its teams, events and chats will be removed from Benched Parents.', () => d.removeAccount(a.id))} hitSlop={10}>
              <Ionicons name="close-circle-outline" size={20} color={C.faint} />
            </Pressable>
          </View>
        ))}
        {d.gcCapture.supported && (
          <View style={s.kidRow}>
            <Ionicons name={d.gcCapture.enabled ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={d.gcCapture.enabled ? C.ok : C.faint} />
            <View style={{ flex: 1 }}>
              <Text style={s.kidName}>GameChanger chat</Text>
              <Text style={s.meta}>
                {d.gcCapture.enabled ? 'On · collected from GameChanger notifications on this phone' : 'Off · needs notification access'}
              </Text>
            </View>
            <Pressable onPress={() => (d.gcCapture.enabled ? d.gcCapture.openSettings() : askNotificationAccess(d.gcCapture.openSettings))} hitSlop={10} accessibilityRole="button">
              <Text style={{ color: C.accent, fontWeight: '700' }}>{d.gcCapture.enabled ? 'Settings' : 'Turn on'}</Text>
            </Pressable>
          </View>
        )}
        {!d.accounts.length && !d.gcCapture.supported && <Text style={s.hint}>Nothing connected yet.</Text>}
      </Card>

      {Platform.OS !== 'web' && (
        <>
          <SectionTitle>Alerts</SectionTitle>
          <Card>
            {ALERT_ROWS.map((r) => (
              <View key={r.kind} style={s.kidRow}>
                <Ionicons name={r.icon} size={20} color={alerts[r.kind] ? C.ok : C.faint} />
                <View style={{ flex: 1 }}>
                  <Text style={s.kidName}>{r.title}</Text>
                  <Text style={s.meta}>{r.body}</Text>
                </View>
                <Switch value={alerts[r.kind]} onValueChange={(on) => toggleAlert(r.kind, on)} accessibilityLabel={r.title} />
              </View>
            ))}
          </Card>
        </>
      )}

      <LeaveByCard />
      <CalendarCard />

      <View style={{ gap: 10, marginTop: 14 }}>
        <Button title="Connect TeamSnap" icon="add-circle-outline" onPress={() => router.push('/connect/teamsnap')} />
        <Button title="Add a GameChanger team" icon="add-circle-outline" onPress={() => router.push('/connect/gamechanger')} />
        <Button title="Add another calendar link" kind="secondary" icon="calendar-outline" onPress={() => router.push('/connect/ics')} />
        {!d.accounts.some((a) => a.provider === 'demo') && (
          <Button title="Load sample data" kind="secondary" icon="sparkles-outline" onPress={() => d.addAccount('demo', 'Sample family', {})} />
        )}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  kidRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  swatch: { width: 22, height: 22, borderRadius: 11 },
  kidName: { flex: 1, fontSize: 16, fontWeight: '600', color: C.text },
  meta: { fontSize: 12, color: C.sub },
  hint: { fontSize: 13, color: C.sub, paddingHorizontal: 4 },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  input: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: C.text, minHeight: 44 },
  inactiveHead: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 4, marginTop: 6 },
  inactiveTitle: { fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 2 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamName: { fontSize: 16, fontWeight: '700', color: C.text },
  kidPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kidChip: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 5 },
});

/** " · signed in until Fri, Dec 12, 3:40 PM" etc. for a TeamSnap account row. */
function signInNote(renews: string | undefined, until: number | undefined, signedOut: boolean): string {
  if (signedOut) return '';
  if (renews) return ' · stays signed in';
  if (!until) return renews === undefined ? '' : " · sign-in expires (TeamSnap didn't say when)";
  if (until <= Date.now()) return ' · sign-in expired';
  const sameYear = new Date(until).getFullYear() === new Date().getFullYear();
  const when = new Date(until).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit',
  });
  return ` · signed in until ${when}`;
}
