import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { DONATION_URL } from '../lib/config';
import { C } from '../theme';
import { Card } from './ui';

// Apple only allows tips to an app's developer through in-app purchase, so this is Android-only.
const shown = () => !!DONATION_URL && Platform.OS !== 'ios';
const openDonation = () => WebBrowser.openBrowserAsync(DONATION_URL).catch(() => Linking.openURL(DONATION_URL));

/** Family tab: an optional tip for Benched Parents' developer, opened in the browser. */
export function SupportCard() {
  if (!shown()) return null;
  return (
    <Card>
      <Pressable onPress={openDonation} style={s.row} accessibilityRole="link" accessibilityLabel="Support the developer on Buy Me a Coffee">
        <Ionicons name="cafe" size={24} color="#C77700" />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Support the developer</Text>
          <Text style={s.meta}>Benched Parents is free with no ads. If it helps your family, buy me a coffee. Totally optional: it doesn't unlock anything.</Text>
        </View>
        <Ionicons name="open-outline" size={18} color={C.accent} />
      </Pressable>
    </Card>
  );
}

/** Today: a quiet one-line link under the schedule. */
export function SupportLink() {
  if (!shown()) return null;
  return (
    <Pressable onPress={openDonation} style={s.link} accessibilityRole="link" accessibilityLabel="Support the developer on Buy Me a Coffee">
      <Ionicons name="cafe-outline" size={16} color={C.sub} />
      <Text style={s.linkText}>Enjoying Benched Parents? <Text style={{ color: C.accent, fontWeight: '700' }}>Buy the developer a coffee</Text></Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontWeight: '800', color: C.text, fontSize: 16 },
  meta: { fontSize: 13, color: C.sub },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 18 },
  linkText: { fontSize: 13, color: C.sub },
});
