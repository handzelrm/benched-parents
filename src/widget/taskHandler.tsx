import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { UpNextWidget } from './UpNextWidget';
import { WIDGET_KEY, WIDGET_NAME, type WidgetItem } from './widgetData';

/** Draws the widget when it's added, resized, or on Android's periodic update (from what the app saved). */
export async function widgetTaskHandler({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetInfo.widgetName !== WIDGET_NAME || widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  const raw = await AsyncStorage.getItem(WIDGET_KEY).catch(() => null);
  const items: WidgetItem[] = raw ? JSON.parse(raw) : [];
  renderWidget(<UpNextWidget items={items} />);
}
