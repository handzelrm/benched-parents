import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { FilterBar } from '../../components/FilterBar';
import { Empty, KidNames, SourceTag, ThreadRow, styles as ui } from '../../components/ui';
import { PROVIDER_LABEL } from '../../domain/types';
import { openInApp } from '../../lib/openApp';
import { highlight, searchChats } from '../../lib/search';
import { relativeShort } from '../../lib/dates';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';
import { askNotificationAccess } from '../../lib/notificationAccess';

export default function Chats() {
  const d = useData();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const hits = useMemo(() => (searching ? searchChats(query, d.threads, d.messages) : []), [searching, query, d.threads, d.messages]);
  const list = unreadOnly ? d.threads.filter((t) => d.unreadFor(t) > 0) : d.threads;
  const totalUnread = d.threads.reduce((n, t) => n + d.unreadFor(t), 0);

  return (
    <View style={{ flex: 1 }}>
      <FilterBar />
      <View style={s.bar}>
        <Text style={s.count}>{totalUnread ? `${totalUnread} unread` : 'All caught up'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => setUnreadOnly((v) => !v)} style={[s.toggle, unreadOnly && { backgroundColor: C.accent }]}>
            <Text style={[s.toggleText, unreadOnly && { color: '#fff' }]}>Unread only</Text>
          </Pressable>
          {d.composeTeams.length > 0 && (
            <Pressable onPress={() => router.push('/compose')} style={[s.toggle, { backgroundColor: C.accent, flexDirection: 'row', gap: 4 }]}
              accessibilityRole="button" accessibilityLabel="New message board post">
              <Ionicons name="create-outline" size={15} color="#fff" />
              <Text style={[s.toggleText, { color: '#fff' }]}>New post</Text>
            </Pressable>
          )}
        </View>
      </View>
      <View style={s.searchBox}>
        <Ionicons name="search" size={16} color={C.faint} />
        <TextInput
          value={query} onChangeText={setQuery} onFocus={() => d.loadAllForSearch()}
          placeholder="Search all chats" placeholderTextColor={C.faint} style={s.searchInput}
          returnKeyType="search" autoCorrect={false} accessibilityLabel="Search all chats"
        />
        {searching && (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={C.faint} />
          </Pressable>
        )}
      </View>
      {searching && (
        <FlatList
          data={hits}
          keyExtractor={(h) => h.thread.id + (h.message?.id ?? '')}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable style={s.hit} onPress={() => router.push(`/chat/${encodeURIComponent(item.thread.id)}`)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={s.hitTitle} numberOfLines={1}>{item.thread.title}</Text>
                <SourceTag source={item.thread.provider} />
                {item.message && <Text style={s.hitTime}>{relativeShort(item.message.sentAt)}</Text>}
              </View>
              {item.message && (
                <Text style={s.hitText} numberOfLines={3}>
                  <Text style={{ fontWeight: '700' }}>{item.message.author}: </Text>
                  {highlight(item.message.text, query).map((p, i) => (
                    <Text key={i} style={p.match ? s.mark : undefined}>{p.text}</Text>
                  ))}
                </Text>
              )}
            </Pressable>
          )}
          ListEmptyComponent={<Empty icon="search" title="No matches" body="Search covers every chat Benched Parents has loaded on this phone." />}
        />
      )}
      {!searching && d.gcCapture.supported && !d.gcCapture.enabled && d.teams.some((t) => t.provider === 'gamechanger') && (
        <View style={s.gcCard}>
          <Text style={s.gcTitle}>See GameChanger team chats here</Text>
          <Text style={s.gcBody}>
            GameChanger has no public API, so Benched Parents can collect its chat messages from your notifications. Android will ask
            you to give Benched Parents notification access. Benched Parents only reads GameChanger and TeamSnap notifications, and they stay on this phone.
          </Text>
          <Pressable style={s.gcBtn} onPress={() => askNotificationAccess(d.gcCapture.openSettings)} accessibilityRole="button">
            <Text style={s.gcBtnText}>Turn on notification access</Text>
          </Pressable>
        </View>
      )}
      {!searching && <FlatList
        data={list}
        keyExtractor={(t) => t.id}
        refreshControl={<RefreshControl refreshing={d.refreshing} onRefresh={() => d.refresh(undefined, true)} />}
        renderItem={({ item }) => (
          <ThreadRow thread={item} team={d.teamById.get(item.teamId)} kids={d.kidsForTeam(item.teamId)}
            unread={d.unreadFor(item)} onPress={() => router.push(`/chat/${encodeURIComponent(item.id)}`)} />
        )}
        ListEmptyComponent={
          d.teamsWithoutChat.length ? undefined : <Empty icon="chatbubbles-outline" title="No chats" body="Nothing matches these filters." />
        }
        ListFooterComponent={
          d.teamsWithoutChat.length && !unreadOnly ? (
            <View>
              <Text style={s.footHead}>Team chat in the team's app</Text>
              {d.teamsWithoutChat.map((t) => (
                <Pressable key={t.id} style={ui.row} onPress={() => openInApp(t.provider, { teamName: t.name, teamRemoteId: t.remoteId })}>
                  <View style={[ui.avatar, { backgroundColor: d.kidsForTeam(t.id)[0]?.color ?? C.faint }]}>
                    <Text style={ui.avatarText}>{t.name.slice(0, 1)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={ui.title}>{t.name}</Text>
                    <View style={ui.inline}><KidNames kids={d.kidsForTeam(t.id)} /><SourceTag source={t.provider} /></View>
                  </View>
                  <Text style={{ color: C.accent, fontWeight: '600' }}>{t.provider === 'teamsnap' ? 'Team Chat' : `Open ${PROVIDER_LABEL[t.provider]}`}</Text>
                  <Ionicons name="open-outline" size={16} color={C.accent} />
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      />}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  count: { color: C.sub, fontWeight: '700' },
  toggle: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.accentSoft },
  toggleText: { color: C.accent, fontWeight: '700', fontSize: 13 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 12,
    borderRadius: 12, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, color: C.text },
  hit: { backgroundColor: C.card, paddingVertical: 12, paddingHorizontal: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  hitTitle: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: C.text },
  hitTime: { marginLeft: 'auto', fontSize: 12, color: C.faint },
  hitText: { fontSize: 14, color: C.sub, lineHeight: 20 },
  mark: { backgroundColor: '#FFE58A', color: C.text },
  gcCard: { marginHorizontal: 12, marginBottom: 10, padding: 14, borderRadius: 14, backgroundColor: C.card, gap: 8 },
  gcTitle: { fontSize: 16, fontWeight: '800', color: C.text },
  gcBody: { fontSize: 13, color: C.sub, lineHeight: 19 },
  gcBtn: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  gcBtnText: { color: '#fff', fontWeight: '700' },
  footHead: { fontSize: 12, fontWeight: '800', color: C.sub, textTransform: 'uppercase', padding: 16, paddingBottom: 6 },
});
