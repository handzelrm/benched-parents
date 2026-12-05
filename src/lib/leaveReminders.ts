import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { SportEvent } from '../domain/types';
import { timeLabel } from './dates';
import type { LeavePlan } from './leaveBy';
import { rinkName } from './rinks';

const PREFIX = 'leave:';
export const LEAVE_CHANNEL = 'leave-by';

export interface LeaveReminder {
  event: SportEvent;
  plan: LeavePlan;
  remindAt: Date;
  who: string;
  driver?: string;
  wifi?: { network: string; password: string };
}

export function reminderText(r: LeaveReminder): { title: string; body: string } {
  const { event: e, plan } = r;
  const where = e.location ? rinkName(e.location) : undefined;
  const lines = [
    `${e.title} at ${timeLabel(e.start)}${where ? ` · ${where}` : ''}`,
    `Arrive ${timeLabel(plan.arriveAt.toISOString())} (${plan.early} min early${plan.fromTeam ? ', team time' : ''}) · ${plan.driveSource === 'set' ? '' : 'about '}${plan.drive} min drive`,
  ];
  if (r.driver) lines.push(`${r.driver} is driving`);
  if (r.wifi) lines.push(`Rink Wi-Fi: ${r.wifi.network}${r.wifi.password ? ` / ${r.wifi.password}` : ' (open)'}`);
  return { title: `Leave by ${timeLabel(plan.leaveAt.toISOString())}${r.who ? ` · ${r.who}` : ''}`, body: lines.join('\n') };
}

/** Replaces Benched Parents' scheduled leave-by reminders with these. */
export async function scheduleLeaveReminders(list: LeaveReminder[]): Promise<void> {
  if (Platform.OS === 'web') return;
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(existing.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!list.length) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(LEAVE_CHANNEL, {
      name: 'Leave-by reminders', description: 'When to leave for games and practices', importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const now = Date.now();
  for (const r of list.slice(0, 40)) {
    if (r.remindAt.getTime() <= now) continue;
    const { title, body } = reminderText(r);
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${r.event.id}`.slice(0, 200),
      content: { title, body, data: { url: `/event/${encodeURIComponent(r.event.id)}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.remindAt, ...(Platform.OS === 'android' ? { channelId: LEAVE_CHANNEL } : {}) },
    });
  }
}

export async function notificationsAllowed(ask: boolean): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return ask ? (await Notifications.requestPermissionsAsync()).granted : false;
}
