import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { PROVIDER_LABEL, type ChatThread, type Kid, type ProviderId, type SportEvent, type Team } from '../domain/types';
import { relativeShort, timeRange } from '../lib/dates';
import { C, radius, SOURCE_STYLE } from '../theme';

export function SourceTag({ source, long }: { source: ProviderId; long?: boolean }) {
  const s = SOURCE_STYLE[source];
  return (
    <View style={[styles.tag, { backgroundColor: s.bg }]}>
      <Text style={[styles.tagText, { color: s.fg }]}>{long ? PROVIDER_LABEL[source] : s.short}</Text>
    </View>
  );
}

export function KidDots({ kids, size = 10 }: { kids: Kid[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {kids.map((k) => <View key={k.id} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: k.color }} />)}
    </View>
  );
}

export function KidNames({ kids }: { kids: Kid[] }) {
  if (!kids.length) return <Text style={styles.meta}>Unassigned</Text>;
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {kids.map((k) => <Text key={k.id} style={[styles.kidName, { color: k.color }]}>{k.name}</Text>)}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section}>{children}</Text>
      {right}
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', icon, disabled }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; disabled?: boolean;
}) {
  const bg = kind === 'primary' ? C.accent : kind === 'danger' ? '#FDECEC' : C.accentSoft;
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? C.danger : C.accent;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      {icon && <Ionicons name={icon} size={18} color={fg} />}
      <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

const KIND_ICON = { game: 'trophy-outline', practice: 'fitness-outline', event: 'calendar-outline' } as const;

export function EventRow({ event, team, kids, onPress, conflict, driver }: {
  event: SportEvent; team?: Team; kids: Kid[]; onPress: () => void; conflict?: boolean; driver?: string;
}) {
  const stripe = kids[0]?.color ?? C.faint;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={[styles.stripe, { backgroundColor: stripe }]} />
      <View style={styles.timeCol}>
        <Text style={styles.time}>{timeRange(event.start, undefined, event.allDay)}</Text>
        {event.kind === 'game' && event.homeAway && <Text style={styles.meta}>{event.homeAway === 'home' ? 'Home' : 'Away'}</Text>}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.inline}>
          <Ionicons name={KIND_ICON[event.kind]} size={15} color={C.sub} />
          <Text style={styles.title} numberOfLines={1}>{event.title}</Text>
        </View>
        <Text style={styles.meta} numberOfLines={1}>{team?.name ?? 'Team'}{event.location ? ` · ${event.location}` : ''}</Text>
        <View style={styles.inline}>
          <KidNames kids={kids} />
          <SourceTag source={event.provider} />
          {conflict && (
            <View style={[styles.tag, { backgroundColor: C.warnSoft }]}><Text style={[styles.tagText, { color: C.warn }]}>OVERLAP</Text></View>
          )}
          {event.rsvp && event.rsvp !== 'none' && <RsvpPill status={event.rsvp} />}
          {!!driver && (
            <View style={styles.inline}><Ionicons name="car-outline" size={13} color={C.sub} /><Text style={styles.meta} numberOfLines={1}>{driver}</Text></View>
          )}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.faint} />
    </Pressable>
  );
}

export function RsvpPill({ status }: { status: string }) {
  const map: Record<string, [string, string, string]> = {
    yes: ['Going', C.ok, C.okSoft], no: ['Not going', C.danger, '#FDECEC'], maybe: ['Maybe', C.warn, C.warnSoft],
  };
  const v = map[status];
  if (!v) return null;
  return <View style={[styles.tag, { backgroundColor: v[2] }]}><Text style={[styles.tagText, { color: v[1] }]}>{v[0].toUpperCase()}</Text></View>;
}

export function ThreadRow({ thread, team, kids, unread, onPress }: {
  thread: ChatThread; team?: Team; kids: Kid[]; unread: number; onPress: () => void;
}) {
  const last = thread.lastMessage;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={[styles.avatar, { backgroundColor: kids[0]?.color ?? C.faint }]}>
        <Text style={styles.avatarText}>{(team?.name ?? thread.title).slice(0, 1)}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.inline}>
          <Text style={[styles.title, { flex: 1 }, unread > 0 && { fontWeight: '800' }]} numberOfLines={1}>{thread.title}</Text>
          {last && <Text style={styles.meta}>{relativeShort(last.sentAt)}</Text>}
        </View>
        <Text style={[styles.preview, unread > 0 && { color: C.text }]} numberOfLines={2}>
          {last ? `${last.mine ? 'You' : last.author}: ${last.text || (last.image ? '📷 Photo' : '')}` : 'No messages yet'}
        </Text>
        <View style={styles.inline}>
          <KidNames kids={kids} />
          <SourceTag source={thread.provider} />
          {team && team.name !== thread.title && <Text style={styles.meta} numberOfLines={1}>{team.name}</Text>}
        </View>
      </View>
      {unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unread}</Text></View>}
    </Pressable>
  );
}

export function Empty({ icon, title, body, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={C.faint} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {body && <Text style={styles.emptyBody}>{body}</Text>}
      <View style={{ gap: 10, alignSelf: 'stretch', marginTop: 8 }}>{children}</View>
    </View>
  );
}

export const styles = StyleSheet.create({
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  kidName: { fontSize: 12, fontWeight: '700' },
  card: { backgroundColor: C.card, borderRadius: radius, padding: 14, gap: 8 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 8, paddingHorizontal: 4 },
  section: { fontSize: 13, fontWeight: '800', color: C.sub, textTransform: 'uppercase', letterSpacing: 0.6 },
  btn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  btnText: { fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, paddingVertical: 12, paddingRight: 12, paddingLeft: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  stripe: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginLeft: -4 },
  timeCol: { width: 70 },
  time: { fontSize: 14, fontWeight: '700', color: C.text },
  title: { fontSize: 15, fontWeight: '600', color: C.text, flexShrink: 1 },
  meta: { fontSize: 12, color: C.sub },
  preview: { fontSize: 14, color: C.sub },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', padding: 32, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: C.text, textAlign: 'center' },
  emptyBody: { fontSize: 14, color: C.sub, textAlign: 'center', lineHeight: 20 },
});
