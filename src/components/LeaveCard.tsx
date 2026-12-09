import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SportEvent } from '../domain/types';
import { timeLabel } from '../lib/dates';
import { DRIVE_CHOICES } from '../lib/leaveBy';
import { rinkKey, rinkName } from '../lib/rinks';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Chips } from './LeaveByCard';
import { Card } from './ui';

const miles = (km: number) => {
  const mi = km * 0.621;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`;
};

/** Event screen: when to leave, when to arrive, and the drive time to this rink (changeable). */
export function LeaveCard({ event }: { event: SportEvent }) {
  const d = useData();
  const [editing, setEditing] = useState(false);
  const plan = d.leavePlanFor(event);
  if (!plan) return null;
  const k = rinkKey(event.location);
  const where = event.location ? rinkName(event.location) : 'the rink';
  const found = plan.place ? `, rink found in ${plan.place}` : '';
  const src = plan.driveSource === 'set' ? 'your time'
    : plan.driveSource === 'road' ? `Google road time, ${miles(plan.km!)}${found}`
    : plan.driveSource === 'estimate' ? `estimated: ${miles(plan.km!)} from home in a straight line${found}`
    : d.leavePrefs.home ? 'default: rink not found on the map' : 'default: set your home on the Family tab';

  return (
    <Card>
      <View style={s.head}>
        <Ionicons name="alarm-outline" size={20} color={C.accent} />
        <Text style={[s.title, { flex: 1 }]}>Leave by {timeLabel(plan.leaveAt.toISOString())}</Text>
        {!d.leavePrefs.on && <Text style={s.link} onPress={() => router.navigate('/family')}>Remind me</Text>}
      </View>
      <Text style={s.meta}>
        Arrive {timeLabel(plan.arriveAt.toISOString())}, {plan.early ? `${plan.early} min early` : 'on time'}{plan.fromTeam ? ' (team time)' : ''} ·{' '}
        {plan.driveSource === 'set' ? '' : 'about '}{plan.drive} min to {where} ({src})
      </Text>
      {k && (editing ? (
        <View style={{ gap: 6 }}>
          <Text style={s.label}>Drive time to {where}</Text>
          <Chips values={DRIVE_CHOICES} value={d.rinkDrive[k] ?? -1} onPick={(v) => { d.setRinkDrive(k, v); setEditing(false); }} label={(v) => `${v} min`} />
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {d.rinkDrive[k] !== undefined && <Text style={s.link} onPress={() => { d.setRinkDrive(k, undefined); setEditing(false); }}>Use the estimate</Text>}
            <Text style={[s.link, { color: C.sub }]} onPress={() => setEditing(false)}>Cancel</Text>
          </View>
        </View>
      ) : (
        <Text style={s.link} onPress={() => setEditing(true)}>Change drive time</Text>
      ))}
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontWeight: '800', color: C.text, fontSize: 16 },
  label: { fontSize: 13, color: C.text, fontWeight: '600' },
  meta: { fontSize: 13, color: C.sub },
  link: { color: C.accent, fontWeight: '700', fontSize: 14 },
});
