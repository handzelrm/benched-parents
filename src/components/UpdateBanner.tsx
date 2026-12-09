import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { NotificationCapture } from '../../modules/sideline-notifications';
import { C } from '../theme';

const ALERTED_KEY = 'sideline:update:alerted';
/** Check Google Play at most this often while the app is in use. */
const EVERY_MS = 3 * 3600 * 1000;

/**
 * "An update is available" on the Today tab, with a button that installs it through Google Play.
 * The first time each new version is seen, an alert also asks. Android, Play installs only.
 */
export function UpdateBanner() {
  const [version, setVersion] = useState<number>();
  const last = useRef(0);

  const update = useCallback(async () => {
    const r = await NotificationCapture.startUpdate();
    if (r === 'none') Alert.alert('Update Benched Parents', 'Open the Play Store and update Benched Parents there.');
  }, []);

  const check = useCallback(async () => {
    if (Platform.OS !== 'android' || Date.now() - last.current < EVERY_MS) return;
    last.current = Date.now();
    const r = await NotificationCapture.checkForUpdate().catch(() => null);
    if (!r?.available) { setVersion(undefined); return; }
    setVersion(r.versionCode);
    const alerted = Number(await AsyncStorage.getItem(ALERTED_KEY).catch(() => null));
    if (alerted === r.versionCode) return;
    AsyncStorage.setItem(ALERTED_KEY, String(r.versionCode)).catch(() => {});
    Alert.alert('Update available', 'A new version of Benched Parents is ready.', [
      { text: 'Later', style: 'cancel' },
      { text: 'Update', onPress: () => { update().catch(() => {}); } },
    ]);
  }, [update]);

  useEffect(() => {
    // A moment after the screen opens, so startup isn't slowed by the Play check.
    const t = setTimeout(() => { check().catch(() => {}); }, 1500);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check().catch(() => {}); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [check]);

  if (!version) return null;
  return (
    <View style={s.bar}>
      <Ionicons name="arrow-down-circle-outline" size={22} color="#fff" />
      <Text style={s.text}>A new version of Benched Parents is available.</Text>
      <Pressable onPress={() => { update().catch(() => {}); }} style={s.button} accessibilityRole="button" accessibilityLabel="Update Benched Parents">
        <Text style={s.buttonText}>Update</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.accent, paddingHorizontal: 14, paddingVertical: 10 },
  text: { flex: 1, color: '#fff', fontWeight: '600', fontSize: 14 },
  button: { backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  buttonText: { color: C.accent, fontWeight: '800', fontSize: 14 },
});
