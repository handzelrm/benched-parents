import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

export default function TabsLayout() {
  const { threads, unreadFor } = useData();
  const unread = threads.reduce((n, t) => n + unreadFor(t), 0);
  const icon = (name: keyof typeof Ionicons.glyphMap) => {
    const TabIcon = ({ color, size }: { color: unknown; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
    return TabIcon;
  };

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.faint,
        headerStyle: { backgroundColor: C.card },
        headerTitleStyle: { color: C.text, fontWeight: '800', fontSize: 20 },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule', tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen
        name="chats"
        options={{ title: 'Chats', tabBarIcon: icon('chatbubbles-outline'), tabBarBadge: unread > 0 ? unread : undefined }}
      />
      <Tabs.Screen name="rinks" options={{ title: 'Rinks', tabBarIcon: icon('snow-outline') }} />
      <Tabs.Screen name="family" options={{ title: 'Family', tabBarIcon: icon('people-outline') }} />
    </Tabs>
  );
}
