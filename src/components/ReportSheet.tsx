import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { block, report, REPORT_REASONS, safetyError, type ReportKind, type ReportReason } from '../lib/safety';
import { useKeyboardHeight } from '../lib/useKeyboardHeight';
import { C } from '../theme';
import { Button } from './ui';

export interface ReportTarget { kind: ReportKind; id: string; userId?: string; username?: string; what: string }

/** Report something another parent posted, and optionally block them. */
export function ReportSheet({ target, onClose, onDone }: { target: ReportTarget | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<ReportReason>();
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const keyboard = useKeyboardHeight();
  if (!target) return null;
  const who = target.username ?? 'this parent';

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await report(target.kind, target.id, target.userId, reason, note);
      if (alsoBlock && target.userId) await block(target.userId);
      Alert.alert('Thanks for reporting', alsoBlock ? `You won't see ${who}'s posts or family anymore, and they won't see yours.` : 'If other parents report it too, it will be hidden.');
      onDone();
    } catch (e) {
      Alert.alert("Couldn't send the report", safetyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: 18 + keyboard }]}>
        <Text style={s.h}>Report {target.what}</Text>
        {REPORT_REASONS.map((r) => (
          <Pressable key={r.key} onPress={() => setReason(r.key)} style={s.option} accessibilityRole="radio" accessibilityState={{ checked: reason === r.key }}>
            <View style={[s.radio, reason === r.key && s.radioOn]} />
            <Text style={s.label}>{r.label}</Text>
          </Pressable>
        ))}
        <TextInput value={note} onChangeText={setNote} placeholder="Anything else? (optional)" placeholderTextColor={C.faint} maxLength={300} style={s.input} accessibilityLabel="Details" />
        {!!target.userId && (
          <Pressable onPress={() => setAlsoBlock((b) => !b)} style={s.option} accessibilityRole="checkbox" accessibilityState={{ checked: alsoBlock }}>
            <View style={[s.box, alsoBlock && s.radioOn]} />
            <Text style={s.label}>Also block {who}</Text>
          </Pressable>
        )}
        <Button title={busy ? 'Sending…' : 'Send report'} disabled={busy || !reason} onPress={send} />
        <Pressable onPress={onClose} style={{ alignItems: 'center', padding: 8 }}><Text style={s.cancel}>Cancel</Text></Pressable>
      </View>
    </Modal>
  );
}

/** Asks, then blocks a parent. */
export function confirmBlock(userId: string, username: string | undefined, onDone: () => void) {
  const who = username ?? 'this parent';
  Alert.alert(`Block ${who}?`, `You won't see each other's carpool posts, replies or family profile. You can unblock on the Family tab.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Block', style: 'destructive', onPress: () => block(userId).then(onDone, (e) => Alert.alert("Couldn't block", safetyError(e))) },
  ]);
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: C.card, padding: 18, gap: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  h: { fontSize: 17, fontWeight: '800', color: C.text, marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.faint },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: C.faint },
  radioOn: { backgroundColor: C.accent, borderColor: C.accent },
  label: { fontSize: 15, color: C.text },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: C.text },
  cancel: { color: C.accent, fontWeight: '700' },
});
