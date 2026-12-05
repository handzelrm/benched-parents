import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { UpNextWidget } from './UpNextWidget';
import { WIDGET_KEY, WIDGET_NAME, type WidgetItem } from './widgetData';

/** Saves the next events for the widget and redraws any widgets on the home screen. */
export async function updateWidget(items: WidgetItem[]): Promise<void> {
  if (Platform.OS !== 'android') return;
  await AsyncStorage.setItem(WIDGET_KEY, JSON.stringify(items));
  await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => <UpNextWidget items={items} /> });
}
