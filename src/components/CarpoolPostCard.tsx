import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  boardError, DIRECTIONS, deletePost, isOpen, legs, phoneProblem, postHeadline, removeReply, reply, replyLine, setPostClosed, shareNumber,
  statusLine, unshareNumber, type CarpoolContact, type CarpoolPost, type Direction,
} from '../lib/carpoolBoard';
import { dayLabel, timeLabel } from '../lib/dates';
import { replyTarget } from '../lib/safety';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import type { ReportTarget } from './ReportSheet';
import { Card } from './ui';

/** Your own number, kept on this phone only, to fill in next time you share it. */
const MY_PHONE_KEY = 'sideline:myPhone';

/** Directions a reply can pick: the post's own trip, or one leg of a round trip. */
const replyDirections = (d: Direction) => DIRECTIONS.filter((x) => x.key === d || (d === 'round' && legs('round').includes(x.key as 'to' | 'from')));

export function CarpoolPostCard({ post, me, teamName, matches, onChanged, showEvent = true, contacts = [], onReport }: {
  post: CarpoolPost; me?: string; teamName?: string; matches?: number; onChanged: () => void; showEvent?: boolean;
  contacts?: CarpoolContact[]; onReport?: (t: ReportTarget) => void;
}) {
  const d = useData();
  const [sharingTo, setSharingTo] = useState<{ userId: string; name?: string }>();
  const [phone, setPhone] = useState('');
  const mine = post.postedBy === me;
  const myReply = post.replies.find((r) => r.userId === me);
  const [replying, setReplying] = useState(false);
  const [seats, setSeats] = useState(myReply?.seats ?? 1);
  const [direction, setDirection] = useState<Direction>(myReply?.direction ?? post.direction);
  const [note, setNote] = useState(myReply?.note ?? '');
  const [busy, setBusy] = useState(false);
  const open = isOpen(post);

  const run = async (f: () => Promise<void>, fail: string) => {
    setBusy(true);
    try { await f(); onChanged(); } catch (e) { Alert.alert(fail, boardError(e)); } finally { setBusy(false); }
  };
  const send = () => run(async () => { await reply(post.id, seats, direction, note); setReplying(false); }, "Couldn't send that");
  const del = () => Alert.alert('Delete this post?', 'Replies to it are deleted too.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => run(() => deletePost(post.id), "Couldn't delete it") },
  ]);
  const dropReply = (userId: string, name?: string) => Alert.alert(
    userId === me ? 'Take back your reply?' : `Remove ${name ?? 'this'} reply?`, undefined,
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(() => removeReply(post.id, userId), "Couldn't remove it") }],
  );

  const driver = post.eventKey ? d.carpool[post.eventKey] : undefined;
  const setDriver = (name: string) => post.eventKey && d.setDriver(post.eventKey, name)
    .then(() => Alert.alert(`${name} is driving`, `Saved on ${post.eventTitle ?? 'the event'} under Who's driving.`))
    .catch((e) => Alert.alert("Couldn't save who's driving", e instanceof Error ? e.message : String(e)));
  const startShare = async (userId: string, name?: string) => {
    setPhone((await AsyncStorage.getItem(MY_PHONE_KEY)) ?? '');
    setSharingTo({ userId, name });
  };
  const sendNumber = () => sharingTo && run(async () => {
    await shareNumber(post.id, sharingTo.userId, phone);
    await AsyncStorage.setItem(MY_PHONE_KEY, phone.trim());
    setSharingTo(undefined);
  }, "Couldn't share your number");
  const sentTo = (userId: string) => contacts.find((c) => c.fromUser === me && c.toUser === userId);
  const received = contacts.filter((c) => c.toUser === me);
  const nameOf = (userId: string) => (userId === post.postedBy ? post.username : post.replies.find((r) => r.userId === userId)?.username) ?? 'A parent';
  /** Who you can share your number with on this post: repliers (your post) or the poster (you replied). */
  const partners = mine ? post.replies.filter((r) => r.userId !== me).map((r) => ({ userId: r.userId, name: r.username }))
    : myReply ? [{ userId: post.postedBy, name: post.username }] : [];

  const when = post.eventStart ? `${dayLabel(post.eventStart)} ${timeLabel(post.eventStart)}` : undefined;
  const replyVerb = post.kind === 'need' ? 'I can drive' : 'Save seats for my kids';

  return (
    <Card style={{ opacity: open ? 1 : 0.6 }}>
      <View style={s.head}>
        <View style={[s.badge, { backgroundColor: post.kind === 'need' ? C.warnSoft : C.accentSoft }]}>
          <Ionicons name={post.kind === 'need' ? 'hand-left-outline' : 'car-outline'} size={14} color={post.kind === 'need' ? C.warn : C.accent} />
          <Text style={[s.badgeText, { color: post.kind === 'need' ? C.warn : C.accent }]}>{post.kind === 'need' ? 'RIDE NEEDED' : 'SEATS OFFERED'}</Text>
        </View>
        <Text style={[s.meta, { flex: 1 }]} numberOfLines={1}>{teamName}</Text>
        {!mine && onReport && (
          <Pressable onPress={() => onReport({ kind: 'carpool_post', id: post.id, userId: post.postedBy, username: post.username, what: 'this post' })}
            hitSlop={10} accessibilityLabel="Report or block">
            <Ionicons name="flag-outline" size={16} color={C.faint} />
          </Pressable>
        )}
      </View>
      <Text style={s.title}>{post.username ?? 'A parent'}{mine ? ' (you)' : ''}: {postHeadline(post)}</Text>
      {showEvent && (
        <Text style={s.meta}>{post.eventTitle ? `${post.eventTitle}${when ? ` · ${when}` : ''}` : 'Any event (general)'}</Text>
      )}
      {!!post.note && <Text style={s.note}>{post.note}</Text>}
      <Text style={[s.status, { color: open ? (post.kind === 'need' ? C.warn : C.ok) : C.sub }]}>{statusLine(post)}</Text>
      {!!matches && open && (
        <Text style={s.match}>
          <Ionicons name="git-compare-outline" size={13} /> {matches} {post.kind === 'need' ? 'offer' : 'request'}{matches === 1 ? '' : 's'} on the board could work for this
        </Text>
      )}

      {post.replies.map((r) => (
        <View key={r.userId} style={s.reply}>
          <Ionicons name="return-down-forward-outline" size={16} color={C.faint} />
          <View style={{ flex: 1 }}>
            <Text style={s.replyText}>{r.username ?? 'A parent'}{r.userId === me ? ' (you)' : ''}: {replyLine(post.kind, r)}</Text>
            {!!r.note && <Text style={s.meta}>{r.note}</Text>}
            {mine && post.kind === 'need' && !!post.eventKey && !!r.username && (
              driver === r.username
                ? <Text style={s.driving}><Ionicons name="checkmark-circle" size={13} /> Driving</Text>
                : <Text style={s.smallLink} onPress={() => setDriver(r.username!)}>Set as driver</Text>
            )}
          </View>
          {r.userId !== me && onReport && (
            <Pressable onPress={() => onReport({ kind: 'carpool_reply', id: replyTarget(post.id, r.userId), userId: r.userId, username: r.username, what: 'this reply' })}
              hitSlop={8} accessibilityLabel="Report or block">
              <Ionicons name="flag-outline" size={15} color={C.faint} />
            </Pressable>
          )}
          {(r.userId === me || mine) && (
            <Pressable onPress={() => dropReply(r.userId, r.username)} hitSlop={8} accessibilityLabel="Remove reply">
              <Ionicons name="close-circle-outline" size={18} color={C.faint} />
            </Pressable>
          )}
        </View>
      ))}

      {received.map((c) => (
        <View key={c.fromUser} style={s.phoneRow}>
          <Ionicons name="call-outline" size={16} color={C.ok} />
          <Text style={[s.replyText, { flex: 1 }]}>{nameOf(c.fromUser)}: {c.phone}</Text>
          <Text style={s.smallLink} onPress={() => Linking.openURL(`tel:${c.phone.replace(/[^0-9+]/g, '')}`)}>Call</Text>
          <Text style={s.smallLink} onPress={() => Linking.openURL(`sms:${c.phone.replace(/[^0-9+]/g, '')}`)}>Text</Text>
        </View>
      ))}
      {partners.map((p) => {
        const sent = sentTo(p.userId);
        return sent ? (
          <Text key={p.userId} style={s.meta}>
            You shared {sent.phone} with {p.name ?? 'them'} · <Text style={s.smallLink} onPress={() => run(() => unshareNumber(post.id, p.userId), "Couldn't take it back")}>Take back</Text>
          </Text>
        ) : sharingTo?.userId === p.userId ? null : (
          <Text key={p.userId} style={s.smallLink} onPress={() => startShare(p.userId, p.name)}>
            <Ionicons name="call-outline" size={13} /> Share my number with {p.name ?? 'them'}
          </Text>
        );
      })}
      {!!sharingTo && (
        <View style={s.form}>
          <Text style={s.label}>Your number, for {sharingTo.name ?? 'this parent'} only</Text>
          <TextInput value={phone} onChangeText={setPhone} placeholder="412-555-0123" placeholderTextColor={C.faint} keyboardType="phone-pad"
            maxLength={25} style={s.input} accessibilityLabel="Your phone number" autoFocus />
          {!!phone.trim() && !!phoneProblem(phone) && <Text style={{ color: C.danger, fontSize: 13 }}>{phoneProblem(phone)}</Text>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={sendNumber} disabled={busy || !!phoneProblem(phone)} style={[s.btn, { backgroundColor: C.accent, flex: 1, opacity: phoneProblem(phone) ? 0.5 : 1 }]} accessibilityRole="button">
              <Text style={s.btnText}>{busy ? 'Sharing…' : 'Share'}</Text>
            </Pressable>
            <Pressable onPress={() => setSharingTo(undefined)} style={[s.btn, { backgroundColor: C.accentSoft, flex: 1 }]} accessibilityRole="button">
              <Text style={[s.btnText, { color: C.accent }]}>Cancel</Text>
            </Pressable>
          </View>
          <Text style={s.meta}>Only {sharingTo.name ?? 'this parent'} sees it. You can take it back any time.</Text>
        </View>
      )}
      {!mine && post.kind === 'offer' && !!myReply && !!post.eventKey && !!post.username && (
        driver === post.username
          ? <Text style={s.driving}><Ionicons name="checkmark-circle" size={13} /> {post.username} is driving</Text>
          : <Text style={s.smallLink} onPress={() => setDriver(post.username!)}>Set {post.username} as driver</Text>
      )}

      {replying ? (
        <View style={s.form}>
          <Text style={s.label}>{post.kind === 'need' ? 'How many of their kids can you take?' : 'How many of your kids?'}</Text>
          <View style={s.stepper}>
            <Pressable onPress={() => setSeats((n) => Math.max(1, n - 1))} style={s.step} accessibilityLabel="Fewer"><Ionicons name="remove" size={18} color={C.accent} /></Pressable>
            <Text style={s.count}>{seats}</Text>
            <Pressable onPress={() => setSeats((n) => Math.min(8, n + 1))} style={s.step} accessibilityLabel="More"><Ionicons name="add" size={18} color={C.accent} /></Pressable>
          </View>
          <View style={s.chips}>
            {replyDirections(post.direction).map((d) => (
              <Pressable key={d.key} onPress={() => setDirection(d.key)} style={[s.chip, direction === d.key && s.chipOn]} accessibilityState={{ selected: direction === d.key }}>
                <Text style={[s.chipText, direction === d.key && { color: '#fff' }]}>{d.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={note} onChangeText={setNote} placeholder="Note, e.g. meet at the front doors" placeholderTextColor={C.faint}
            maxLength={300} style={s.input} accessibilityLabel="Note" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={send} disabled={busy} style={[s.btn, { backgroundColor: C.accent, flex: 1 }]} accessibilityRole="button">
              <Text style={s.btnText}>{busy ? 'Sending…' : myReply ? 'Update' : 'Send'}</Text>
            </Pressable>
            <Pressable onPress={() => setReplying(false)} style={[s.btn, { backgroundColor: C.accentSoft, flex: 1 }]} accessibilityRole="button">
              <Text style={[s.btnText, { color: C.accent }]}>Cancel</Text>
            </Pressable>
          </View>
          <Text style={s.meta}>Sort out pickup details in your team chat.</Text>
        </View>
      ) : (
        <View style={s.actions}>
          {!mine && open && !myReply && <Action icon={post.kind === 'need' ? 'car-outline' : 'people-outline'} label={replyVerb} onPress={() => setReplying(true)} />}
          {!mine && myReply && <Action icon="create-outline" label="Change my reply" onPress={() => setReplying(true)} />}
          {mine && <Action icon={post.closed ? 'refresh-outline' : 'checkmark-done-outline'} label={post.closed ? 'Reopen' : 'Mark sorted'}
            onPress={() => run(() => setPostClosed(post.id, !post.closed), "Couldn't change it")} />}
          {mine && <Action icon="trash-outline" label="Delete" onPress={del} danger />}
        </View>
      )}
    </Card>
  );
}

function Action({ icon, label, onPress, danger }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={s.action} accessibilityRole="button" hitSlop={4}>
      <Ionicons name={icon} size={16} color={danger ? C.danger : C.accent} />
      <Text style={[s.actionText, danger && { color: C.danger }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '700', color: C.text },
  meta: { fontSize: 13, color: C.sub, flexShrink: 1 },
  note: { fontSize: 14, color: C.text, backgroundColor: C.bg, borderRadius: 8, padding: 8 },
  status: { fontSize: 13, fontWeight: '700' },
  match: { fontSize: 13, color: C.accent, fontWeight: '600' },
  reply: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 4 },
  replyText: { fontSize: 14, color: C.text, fontWeight: '600' },
  form: { gap: 8, paddingTop: 6 },
  label: { fontSize: 14, fontWeight: '600', color: C.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  step: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 20, fontWeight: '800', color: C.text, minWidth: 20, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.accentSoft },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.accent, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  btn: { borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
  smallLink: { color: C.accent, fontWeight: '700', fontSize: 13 },
  driving: { color: C.ok, fontWeight: '700', fontSize: 13 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingTop: 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionText: { color: C.accent, fontWeight: '700', fontSize: 14 },
});
