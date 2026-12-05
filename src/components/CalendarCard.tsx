import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { phoneCalendarOn, turnOffPhoneCalendar, turnOnPhoneCalendar } from '../lib/phoneCalendar';
import { useData } from '../store/DataContext';
import { C } from '../theme';
import { Card, SectionTitle } from './ui';

/** "Add to your phone's calendar": one calendar per kid, kept up to date by Benched Parents. */
export function CalendarCard() {
  const d = useData();
  const [on, setOn] = useState(false);
  useEffect(() => { phoneCalendarOn().then(setOn).catch(() => {}); }, []);
  if (Platform.OS === 'web') return null;

  const toggle = async (next: boolean) => {
    if (next) {
      const ok = await turnOnPhoneCalendar().catch(() => false);
      if (!ok) {
        Alert.alert('Calendar access is off', `Allow calendar access for Benched Parents in ${Platform.OS === 'ios' ? 'iPhone' : 'Android'} settings to add events.`);
        return;
      }
      setOn(true);
      d.syncCalendar();
    } else {
      Alert.alert('Remove Benched Parents from your calendar?', "Benched Parents' calendars and the events it added are deleted from this phone. Your other calendars aren't touched.", [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => { turnOffPhoneCalendar().then(() => setOn(false)).catch(() => {}); } },
      ]);
    }
  };

  return (
    <>
      <SectionTitle>Phone calendar</SectionTitle>
      <Card>
        <View style={s.row}>
          <Ionicons name="calendar" size={20} color={on ? C.ok : C.faint} />
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Add events to your calendar</Text>
            <Text style={s.meta}>
              {on
                ? `Each kid gets a "Benched Parents · name" calendar in their colour, kept up to date for the next 3 months.`
                : 'Shows games and practices in Google Calendar or your phone’s calendar app, one calendar per kid.'}
            </Text>
          </View>
          <Switch value={on} onValueChange={toggle} accessibilityLabel="Add events to your calendar" />
        </View>
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  title: { fontSize: 16, fontWeight: '600', color: C.text },
  meta: { fontSize: 12, color: C.sub },
});
