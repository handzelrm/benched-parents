/** What the home-screen widget shows: the next few events, saved by the app for the widget to read. */
export interface WidgetItem {
  id: string;
  start: string;
  title: string;
  team?: string;
  kids?: string;
  where?: string;
  leaveBy?: string;
  driver?: string;
}

export const WIDGET_KEY = 'sideline:widget';
export const WIDGET_NAME = 'UpNext';

/** The items still ahead (an event counts until 30 minutes after it starts). */
export function upcomingItems(items: WidgetItem[], now: Date): WidgetItem[] {
  return items.filter((i) => new Date(i.start).getTime() > now.getTime() - 30 * 60000);
}
