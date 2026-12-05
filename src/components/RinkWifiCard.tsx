import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { dayLabel } from '../lib/dates';
import {
  confirmRinkWifi, loadRinkWifi, postRinkWifi, removeRinkWifi, reportRinkWifi, REPORT_REASONS, wifiError, wifiProblem, type RinkWifi,
} from '../lib/rinkWifi';
import { useAuth } from '../store/AuthContext';
import { C } from '../theme';
import { Button, Card } from './ui';

/** The rink's guest Wi-Fi, posted by parents for everyone signed in to Benched Parents. */
export function RinkWifiCard({ rinkKey, rinkName }: { rinkKey: string; rinkName: string }) {
  const auth = useAuth();
  const [posts, setPosts] = useState<RinkWifi[]>();
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [network, setNetwork] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string>();
  const [reporting, setReporting] = useState<string>();

  const reload = useCallback(() => {
    loadRinkWifi(rinkKey).then((p) => { setPosts(p); setError(undefined); }).catch((e) => setError(wifiError(e)));
  }, [rinkKey]);
  useEffect(() => { if (auth.signedIn) reload(); }, [auth.signedIn, reload]);

  if (!auth.enabled) return null;

  const post = async () => {
    setBusy(true);
    try {
      await postRinkWifi(rinkKey, rinkName, { network, password, note });
      setNetwork(''); setPassword(''); setNote(''); setAdding(false);
      reload();
    } catch (e) {
      Alert.alert("Couldn't post the Wi-Fi", wifiError(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (p: RinkWifi) => {
    await Clipboard.setStringAsync(p.password);
    setCopied(p.id);
    setTimeout(() => setCopied((c) => (c === p.id ? undefined : c)), 2000);
  };
  const remove = (p: RinkWifi) => Alert.alert('Remove this Wi-Fi post?', `${p.network} will no longer show for other parents.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => removeRinkWifi(p.id).then(reload).catch((e) => Alert.alert("Couldn't remove it", wifiError(e))) },
  ]);
  const myId = auth.session?.user.id;
  const toggleWorks = (p: RinkWifi) => {
    const on = !p.confirmedBy.includes(myId ?? '');
    confirmRinkWifi(p.id, on).then(reload).catch((e) => Alert.alert("Couldn't save that", wifiError(e)));
  };
  const report = (p: RinkWifi, reason: (typeof REPORT_REASONS)[number]['key']) => {
    setReporting(undefined);
    reportRinkWifi(p.id, reason).then(reload).catch((e) => Alert.alert("Couldn't report it", wifiError(e)));
  };
  const problem = network || password || note ? wifiProblem({ network, password, note }) : undefined;

  return (
    <Card>
      <View style={s.head}>
        <Ionicons name="wifi" size={20} color={C.accent} />
        <Text style={[s.h, { flex: 1 }]}>Wi-Fi</Text>
        {!adding && auth.signedIn && (
          <Pressable onPress={() => setAdding(true)} hitSlop={8} accessibilityRole="button">
            <Text style={s.link}>Post Wi-Fi</Text>
          </Pressable>
        )}
      </View>

      {!auth.signedIn ? (
        <Text style={s.meta}>Sign in to see the Wi-Fi other parents posted here.</Text>
      ) : error ? (
        <Pressable onPress={reload}><Text style={s.meta}>{error} Tap to try again.</Text></Pressable>
      ) : !posts ? (
        <ActivityIndicator style={{ alignSelf: 'flex-start' }} />
      ) : !posts.length && !adding ? (
        <Text style={s.meta}>No Wi-Fi posted yet. If the rink has guest Wi-Fi, post it for the next family.</Text>
      ) : (
        posts.map((p, i) => (
          <View key={p.id} style={[s.post, i === 0 && { borderTopWidth: 0 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.network} selectable>{p.network}</Text>
              <Text style={s.password} selectable>{p.password ? p.password : 'Open network, no password'}</Text>
              {!!p.note && <Text style={s.meta}>{p.note}</Text>}
              <Text style={s.by}>
                {p.username ?? 'A parent'} · {dayLabel(p.createdAt)}
                {p.confirmedBy.length ? ` · works for ${p.confirmedBy.length} parent${p.confirmedBy.length === 1 ? '' : 's'}, last ${dayLabel(p.lastConfirmed!)}` : ''}
              </Text>
              <View style={s.actions}>
                {p.postedBy !== myId && (
                  <Pressable onPress={() => toggleWorks(p)} hitSlop={6} accessibilityRole="button" style={s.inline}
                    accessibilityState={{ selected: p.confirmedBy.includes(myId ?? '') }}>
                    <Ionicons name={p.confirmedBy.includes(myId ?? '') ? 'checkmark-circle' : 'checkmark-circle-outline'} size={16} color={C.ok} />
                    <Text style={[s.small, { color: C.ok }]}>Still works</Text>
                  </Pressable>
                )}
                {p.postedBy !== myId && (
                  <Pressable onPress={() => setReporting(reporting === p.id ? undefined : p.id)} hitSlop={6} accessibilityRole="button" style={s.inline}>
                    <Ionicons name="flag-outline" size={14} color={C.faint} />
                    <Text style={[s.small, { color: C.faint }]}>Report</Text>
                  </Pressable>
                )}
              </View>
              {reporting === p.id && (
                <View style={s.reportBox}>
                  <Text style={s.meta}>Why? It disappears for you now, and for everyone if other parents report it too.</Text>
                  {REPORT_REASONS.map((r) => (
                    <Pressable key={r.key} onPress={() => report(p, r.key)} style={s.reason} accessibilityRole="button">
                      <Text style={s.reasonText}>{r.label}</Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => setReporting(undefined)} style={s.reason} accessibilityRole="button">
                    <Text style={[s.reasonText, { color: C.sub }]}>Cancel</Text>
                  </Pressable>
                </View>
              )}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 10 }}>
              {!!p.password && (
                <Pressable onPress={() => copy(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Copy the ${p.network} password`}>
                  <Text style={s.link}>{copied === p.id ? 'Copied' : 'Copy'}</Text>
                </Pressable>
              )}
              {p.postedBy === myId && (
                <Pressable onPress={() => remove(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${p.network}`}>
                  <Ionicons name="trash-outline" size={18} color={C.faint} />
                </Pressable>
              )}
            </View>
          </View>
        ))
      )}

      {adding && (
        <View style={{ gap: 8, paddingTop: 6 }}>
          <Text style={s.meta}>Only post the rink’s public guest Wi-Fi. Everyone on Benched Parents can see it.</Text>
          <TextInput value={network} onChangeText={setNetwork} placeholder="Network name" placeholderTextColor={C.faint}
            autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Network name" />
          <TextInput value={password} onChangeText={setPassword} placeholder="Password (blank if open)" placeholderTextColor={C.faint}
            autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Wi-Fi password" />
          <TextInput value={note} onChangeText={setNote} placeholder="Note, e.g. posted by the snack bar" placeholderTextColor={C.faint}
            style={s.input} accessibilityLabel="Note" />
          {!!problem && <Text style={[s.meta, { color: C.danger }]}>{problem}</Text>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title={busy ? 'Posting…' : 'Post'} disabled={busy || !network.trim() || !!problem} onPress={post} /></View>
            <View style={{ flex: 1 }}><Button title="Cancel" kind="secondary" onPress={() => setAdding(false)} /></View>
          </View>
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h: { fontSize: 16, fontWeight: '800', color: C.text },
  link: { color: C.accent, fontWeight: '700' },
  meta: { fontSize: 13, color: C.sub },
  post: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  network: { fontSize: 15, fontWeight: '700', color: C.text },
  password: { fontSize: 15, color: C.text, fontVariant: ['tabular-nums'] },
  by: { fontSize: 12, color: C.faint },
  actions: { flexDirection: 'row', gap: 16, paddingTop: 4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  small: { fontSize: 13, fontWeight: '600' },
  reportBox: { marginTop: 6, padding: 10, borderRadius: 10, backgroundColor: C.bg, gap: 2 },
  reason: { paddingVertical: 7 },
  reasonText: { fontSize: 14, fontWeight: '600', color: C.accent },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontSize: 15, color: C.text },
});
