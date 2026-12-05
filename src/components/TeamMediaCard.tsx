import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { addMedia, cleanUrl, extrasError, loadMedia, removeMedia, siteName, type MediaKind, type MediaLink } from '../lib/teamExtras';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { ReportSheet, type ReportTarget } from './ReportSheet';
import { Card } from './ui';

const SECTIONS: { kind: MediaKind; label: string; icon: keyof typeof Ionicons.glyphMap; example: string }[] = [
  { kind: 'photos', label: 'Photo albums', icon: 'images-outline', example: 'Google Photos, iCloud, Shutterfly…' },
  { kind: 'videos', label: 'Videos', icon: 'videocam-outline', example: 'YouTube, LiveBarn, Hudl…' },
  { kind: 'donations', label: 'Donate & fundraisers', icon: 'heart-outline', example: 'GoFundMe, team fundraiser, booster club…' },
];

/** Team screen: links to the team's photo albums, game videos and fundraisers. Links only: nothing is uploaded, and no money goes through Benched Parents. */
export function TeamMediaCard({ teamKey }: { teamKey: string }) {
  const auth = useAuth();
  const me = auth.session?.user.id;
  const [links, setLinks] = useState<MediaLink[]>([]);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [adding, setAdding] = useState<MediaKind>();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget>();

  const load = useCallback(async () => {
    if (!auth.signedIn) return;
    try { setLinks(await loadMedia(teamKey)); setError(undefined); } catch (e) { setError(extrasError(e)); } finally { setLoaded(true); }
  }, [teamKey, auth.signedIn]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!auth.signedIn) return null;

  const open = (u: string) => WebBrowser.openBrowserAsync(u).catch(() => Linking.openURL(u)).catch(() => Alert.alert("Couldn't open that link", u));
  const save = async () => {
    if (!adding) return;
    setBusy(true);
    try {
      await addMedia(teamKey, adding, title, url);
      setAdding(undefined); setTitle(''); setUrl('');
      await load();
    } catch (e) {
      Alert.alert("Couldn't add that link", extrasError(e));
    } finally { setBusy(false); }
  };
  const remove = (l: MediaLink) => Alert.alert('Remove this link?', `"${l.title}" comes off the team's list. The album or video itself isn't touched.`, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { try { await removeMedia(l.id); await load(); } catch (e) { Alert.alert("Couldn't remove it", extrasError(e)); } } },
  ]);
  const clean = cleanUrl(url);

  return (
    <Card>
      <Text style={s.title}>Photos, videos & donations</Text>
      <Text style={s.meta}>Links to the team's albums, game videos and fundraisers. Benched Parents only keeps the link: photos and videos stay where they are, and donations are made on that site.</Text>
      {!!error && <Text style={{ color: C.danger }}>{error}</Text>}
      {!loaded && <ActivityIndicator />}
      {SECTIONS.map((sec) => {
        const mine = links.filter((l) => l.kind === sec.kind);
        return (
          <View key={sec.kind} style={s.section}>
            <View style={s.head}>
              <Ionicons name={sec.icon} size={18} color={C.accent} />
              <Text style={s.label}>{sec.label}</Text>
              <Text style={s.add} onPress={() => { setAdding(adding === sec.kind ? undefined : sec.kind); setTitle(''); setUrl(''); }} accessibilityRole="button">
                {adding === sec.kind ? 'Cancel' : '+ Add link'}
              </Text>
            </View>
            {loaded && !mine.length && adding !== sec.kind && <Text style={s.empty}>None yet. {sec.example}</Text>}
            {mine.map((l) => (
              <View key={l.id} style={s.row}>
                <Pressable onPress={() => open(l.url)} style={{ flex: 1 }} accessibilityRole="link" accessibilityLabel={`Open ${l.title}`}>
                  <Text style={s.linkTitle} numberOfLines={1}>{l.title}</Text>
                  <Text style={s.meta} numberOfLines={1}>{siteName(l.url)} · {l.postedBy === me ? 'you' : l.username ?? 'a parent'}</Text>
                </Pressable>
                {l.postedBy === me ? (
                  <Pressable onPress={() => remove(l)} hitSlop={8} accessibilityLabel={`Remove ${l.title}`}><Ionicons name="trash-outline" size={18} color={C.sub} /></Pressable>
                ) : (
                  <Pressable onPress={() => setReporting({ kind: 'media_link', id: l.id, userId: l.postedBy, username: l.username, what: 'link' })} hitSlop={8} accessibilityLabel={`Report ${l.title}`}>
                    <Ionicons name="flag-outline" size={17} color={C.faint} />
                  </Pressable>
                )}
                <Pressable onPress={() => open(l.url)} hitSlop={8}><Ionicons name="open-outline" size={18} color={C.accent} /></Pressable>
              </View>
            ))}
            {adding === sec.kind && (
              <View style={{ gap: 8, paddingTop: 4 }}>
                <TextInput value={url} onChangeText={setUrl} placeholder="Paste the link (https://…)" placeholderTextColor={C.faint} autoCapitalize="none" autoCorrect={false}
                  keyboardType="url" style={s.input} accessibilityLabel="Link" autoFocus />
                <TextInput value={title} onChangeText={setTitle} placeholder={clean ? `Title (default: ${siteName(clean)})` : sec.kind === 'photos' ? 'Title, e.g. Thanksgiving tournament' : sec.kind === 'videos' ? 'Title, e.g. Game vs. Rangers' : 'Title, e.g. Tournament travel fund'}
                  placeholderTextColor={C.faint} maxLength={80} style={s.input} accessibilityLabel="Title" />
                {!!url.trim() && !clean && <Text style={{ color: C.danger, fontSize: 13 }}>That doesn't look like a web link.</Text>}
                <Pressable disabled={!clean || busy} onPress={save} style={[s.btn, { opacity: clean && !busy ? 1 : 0.5 }]} accessibilityRole="button">
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Share with the team</Text>}
                </Pressable>
                <Text style={s.meta}>{sec.kind === 'donations' ? 'Only share fundraisers the team or club has approved.' : 'Make sure the album or video is shared so other parents can open it.'}</Text>
              </View>
            )}
          </View>
        );
      })}
      <ReportSheet key={reporting?.id ?? 'none'} target={reporting ?? null} onClose={() => setReporting(undefined)} onDone={() => { setReporting(undefined); load(); }} />
    </Card>
  );
}

const s = StyleSheet.create({
  title: { fontWeight: '800', color: C.text, fontSize: 16 },
  meta: { fontSize: 13, color: C.sub },
  section: { gap: 6, paddingTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, fontWeight: '700', color: C.text, fontSize: 15 },
  add: { color: C.accent, fontWeight: '700', fontSize: 14 },
  empty: { fontSize: 13, color: C.faint, paddingLeft: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 26, paddingVertical: 4 },
  linkTitle: { fontSize: 15, fontWeight: '600', color: C.accent },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  btn: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
});
