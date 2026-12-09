import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Modal, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, KidNames, SourceTag } from '../../components/ui';
import { PROVIDER_LABEL, type ChatMessage } from '../../domain/types';
import { dayLabel, timeLabel } from '../../lib/dates';
import { EXTERNAL_URL } from '../../providers';
import { useData } from '../../store/DataContext';
import { GC_ACCOUNT } from '../../store/gcChat';
import { splitConversation, TS_ACCOUNT } from '../../store/tsChat';
import { openInApp } from '../../lib/openApp';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { C } from '../../theme';

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = decodeURIComponent(id);
  const d = useData();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const bottomPad = keyboard ? 8 : Math.max(insets.bottom, 8);
  const thread = d.threadById(threadId);
  const team = thread && d.teamById.get(thread.teamId);
  const kids = thread ? d.kidsForTeam(thread.teamId) : [];
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const isGc = thread?.accountId === GC_ACCOUNT;
  const isTsChat = thread?.accountId === TS_ACCOUNT;
  const tsChatName = isTsChat && thread ? splitConversation(thread.remoteId).chat : undefined;
  const gcTeams = d.teams.filter((t) => t.provider === 'gamechanger' && !d.inactiveTeams.has(t.id));

  useEffect(() => {
    if (!thread) return;
    d.loadMessages(threadId).then(() => d.markRead(threadId));
    const t = setInterval(() => d.loadMessages(threadId), 15000); // poll while the thread is open
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, !!thread]);

  const loaded = d.messages[threadId];
  const last = thread?.lastMessage;
  const msgs = useMemo(() => loaded ?? (last ? [last] : []), [loaded, last]);
  const items = useMemo(() => [...msgs].reverse(), [msgs]);

  if (!thread) return <Text style={{ padding: 20 }}>This chat is no longer available.</Text>;

  const openApp = () => openInApp(thread.provider, {
    conversation: isGc || isTsChat ? thread.remoteId : undefined,
    teamName: team?.name, teamRemoteId: team?.remoteId, chatName: tsChatName, webUrl: external,
    topic: thread.provider === 'teamsnap' && thread.remoteId.startsWith('topic:')
      ? { id: thread.remoteId.slice('topic:'.length), title: thread.title } : undefined,
  });

  const send = () => {
    const v = text.trim();
    if (!v) return;
    setText('');
    d.sendMessage(threadId, v);
  };
  const external = thread.externalUrl ?? EXTERNAL_URL[thread.provider];

  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingBottom: keyboard }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <Stack.Screen options={{ title: thread.title }} />
      <View style={s.context}>
        <KidNames kids={kids} />
        <SourceTag source={thread.provider} long />
        {team && <Text style={s.contextText} numberOfLines={1}>{team.name}</Text>}
        {isGc && !!team && (
          <Pressable onPress={() => setPicking((v) => !v)} hitSlop={8}><Text style={s.change}>{picking ? 'Done' : 'Change'}</Text></Pressable>
        )}
      </View>
      {isGc && (picking || !team) && (
        <View style={s.picker}>
          <Text style={s.pickerLabel}>Which team is this chat?</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {gcTeams.map((t) => {
              const on = team?.id === t.id;
              return (
                <Pressable key={t.id} onPress={() => { d.linkGcConversation(thread.remoteId, t.id); setPicking(false); }}
                  style={[s.teamChip, on && { backgroundColor: C.accent, borderColor: C.accent }]}>
                  <Text style={{ color: on ? '#fff' : C.text, fontWeight: '600' }} numberOfLines={1}>{t.name}</Text>
                </Pressable>
              );
            })}
            {!gcTeams.length && <Text style={s.contextText}>Add your GameChanger teams on the Family tab to link this chat.</Text>}
          </ScrollView>
        </View>
      )}
      <FlatList
        inverted
        data={items}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item, index }) => <Bubble m={item} prev={items[index + 1]} onOpenApp={openApp} />}
      />
      {thread.canSend ? (
        <View style={[s.composer, { paddingBottom: bottomPad }]}>
          <TextInput
            value={text} onChangeText={setText} placeholder={`Message ${thread.title}`} placeholderTextColor={C.faint}
            style={s.input} multiline accessibilityLabel="Message"
          />
          <Pressable onPress={send} disabled={!text.trim()} style={[s.send, !text.trim() && { opacity: 0.4 }]} accessibilityLabel="Send">
            <Ionicons name="arrow-up" size={20} color="#fff" />
          </Pressable>
        </View>
      ) : (
        <View style={[s.readonly, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Text style={s.readonlyText}>
            {thread.readOnlyNote ?? `Replying to ${PROVIDER_LABEL[thread.provider]} chats from here isn't supported yet.`}
          </Text>
          {external && (
            <Button
              title={isGc ? 'Open chat in GameChanger' : isTsChat ? `Reply in TeamSnap ${tsChatName}` : `Open in ${PROVIDER_LABEL[thread.provider]}`}
              kind={thread.readOnlyNote && !isTsChat ? 'secondary' : 'primary'}
              icon="open-outline"
              onPress={openApp} />
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, prev, onOpenApp }: { m: ChatMessage; prev?: ChatMessage; onOpenApp: () => void }) {
  const [full, setFull] = useState(false);
  const newDay = !prev || new Date(prev.sentAt).toDateString() !== new Date(m.sentAt).toDateString();
  if (m.missed) {
    return (
      <View>
        {newDay && <Text style={s.dayDivider}>{dayLabel(m.sentAt)}</Text>}
        <Pressable onPress={onOpenApp} style={s.missed} accessibilityRole="button"
          accessibilityLabel={`${m.text}. Open TeamSnap`}>
          <Text style={s.missedTitle}>{m.text}</Text>
          <Text style={s.missedBody}>
            TeamSnap's notification only gave a count{m.author ? `, latest from ${m.author}` : ''}, so these aren't on this phone. Tap to open the chat in TeamSnap.
          </Text>
          <Text style={s.time}>{timeLabel(m.sentAt)}</Text>
        </Pressable>
      </View>
    );
  }
  const showAuthor = !m.mine && (!prev || prev.author !== m.author || newDay);
  return (
    <View>
      {newDay && <Text style={s.dayDivider}>{dayLabel(m.sentAt)}</Text>}
      <View style={[s.bubbleWrap, m.mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
        {showAuthor && <Text style={s.author}>{m.author}</Text>}
        <View style={[s.bubble, m.mine ? s.mine : s.theirs, !!m.image && s.photoBubble]}>
          {!!m.image && (
            <Pressable onPress={() => setFull(true)} accessibilityRole="imagebutton" accessibilityLabel="Photo, tap to enlarge">
              <Image source={{ uri: m.image }} style={s.photo} resizeMode="cover" />
            </Pressable>
          )}
          {!!m.text && <Text style={[{ color: m.mine ? '#fff' : C.text, fontSize: 16, lineHeight: 21 }, !!m.image && { padding: 8 }]}>{m.text}</Text>}
        </View>
        {!!m.image && (
          <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
            <Pressable style={s.viewer} onPress={() => setFull(false)} accessibilityLabel="Close photo">
              <Image source={{ uri: m.image }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            </Pressable>
          </Modal>
        )}
        <Text style={[s.time, m.failed && { color: C.danger }]}>
          {m.failed ? 'Not sent' : m.pending ? 'Sending…' : timeLabel(m.sentAt)}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  missed: { alignSelf: 'center', maxWidth: '88%', alignItems: 'center', gap: 2, marginVertical: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, backgroundColor: C.card },
  missedTitle: { color: C.accent, fontWeight: '700', fontSize: 14 },
  missedBody: { color: C.sub, fontSize: 12, textAlign: 'center' },
  photoBubble: { padding: 0, overflow: 'hidden' },
  photo: { width: 240, height: 240 },
  viewer: { flex: 1, backgroundColor: '#000e', alignItems: 'center', justifyContent: 'center' },
  change: { color: C.accent, fontWeight: '700', fontSize: 13 },
  picker: { backgroundColor: C.card, paddingHorizontal: 14, paddingBottom: 10, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  pickerLabel: { fontSize: 12, fontWeight: '700', color: C.sub, paddingTop: 6 },
  teamChip: { borderWidth: 1, borderColor: C.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 220 },
  context: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  contextText: { color: C.sub, fontSize: 13, flex: 1 },
  dayDivider: { textAlign: 'center', color: C.faint, fontSize: 12, fontWeight: '700', marginVertical: 10 },
  bubbleWrap: { marginVertical: 2 },
  author: { fontSize: 12, color: C.sub, fontWeight: '700', marginLeft: 10, marginBottom: 2, marginTop: 6 },
  bubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18 },
  mine: { backgroundColor: C.accent, borderBottomRightRadius: 5 },
  theirs: { backgroundColor: C.card, borderBottomLeftRadius: 5 },
  time: { fontSize: 11, color: C.faint, marginHorizontal: 10, marginTop: 2 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingTop: 8, backgroundColor: C.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  input: { flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, backgroundColor: C.bg, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 16, color: C.text },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  readonly: { padding: 12, gap: 10, backgroundColor: C.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  readonlyText: { color: C.sub, textAlign: 'center' },
});
