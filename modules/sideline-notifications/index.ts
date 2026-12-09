import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/** An address the phone's geocoder matched. */
export interface FoundAddress { lat: number; lng: number; street?: string | null; city?: string | null; state?: string | null; zip?: string | null; name?: string | null }

/** A chat line captured from a GameChanger or TeamSnap notification on this phone (Android only). */
export interface CapturedMessage {
  id: string;
  pkg: string;
  conversation: string;
  sender: string;
  text: string;
  postedAt: number;
  mine: boolean;
  canReply: boolean;
  /** file:// URI of a photo the notification carried. */
  image?: string;
}

interface NativeModule {
  isEnabled(): boolean;
  isConnected(): boolean;
  openSettings(): void;
  rebind(): void;
  getMessages(): CapturedMessage[];
  canReply(conversation: string): boolean;
  reply(conversation: string, text: string): Promise<boolean>;
  clear(): void;
  debugShape(): string;
  openApp(pkg: string, conversation: string | null, uri: string | null, teamName: string | null, chatName: string | null): OpenResult;
  openTeamSnap(teamId: string | null, links: string[], navItem: number): boolean;
  geocode(address: string): Promise<[number, number] | null>;
  areaAround(lat: number, lng: number): Promise<string | null>;
  findAddress(address: string): Promise<FoundAddress | null>;
  checkForUpdate(): Promise<{ available: boolean; versionCode: number } | null>;
  startUpdate(): Promise<'started' | 'store'>;
  signingSha1(): string | null;
  openAppInfo(): void;
  openTargets(pkg: string): string[];
  addListener(event: 'onMessage', fn: (e: { conversation: string }) => void): EventSubscription;
}

/** "chat" = that conversation, "team" = team page, "app" = main screen, "none" = unavailable. */
export type OpenResult = 'chat' | 'team' | 'app' | 'none';

// Null on iOS and web: iOS doesn't let apps read other apps' notifications.
const native = requireOptionalNativeModule<NativeModule>('SidelineNotifications');

export const notificationCaptureSupported = !!native;

export const NotificationCapture = {
  isEnabled: () => native?.isEnabled() ?? false,
  isConnected: () => native?.isConnected() ?? false,
  openSettings: () => native?.openSettings(),
  rebind: () => native?.rebind(),
  getMessages: (): CapturedMessage[] => native?.getMessages() ?? [],
  canReply: (conversation: string) => native?.canReply(conversation) ?? false,
  reply: (conversation: string, text: string) =>
    native ? native.reply(conversation, text) : Promise.reject(new Error('Not supported on this device.')),
  clear: () => native?.clear(),
  openApp: (pkg: string, conversation?: string, uri?: string, teamName?: string, chatName?: string): OpenResult =>
    native?.openApp(pkg, conversation ?? null, uri ?? null, teamName ?? null, chatName ?? null) ?? 'none',
  /** TeamSnap on a team's tab (3 = Messages), going on to its in-app links. False if it couldn't start. */
  openTeamSnap: (teamId: string | undefined, links: string[] = [], navItem = 3): boolean =>
    native?.openTeamSnap(teamId ?? null, links, navItem) ?? false,
  /** Address → [lat, lng] with the phone's geocoder (no location permission). Null if not found or unavailable. */
  geocode: async (address: string): Promise<[number, number] | null> => (native ? native.geocode(address) : null),
  /** Address → where it is and what it matched (no location permission). */
  findAddress: async (address: string): Promise<FoundAddress | null> => (native ? native.findAddress(address) : null),
  /** "Town, State" around a point (no location permission). */
  areaAround: async (lat: number, lng: number): Promise<string | null> => (native ? native.areaAround(lat, lng) : null),
  /** Google Play: is a newer version out? Null when Play can't tell (sideloaded, offline). */
  checkForUpdate: async (): Promise<{ available: boolean; versionCode: number } | null> => (native ? native.checkForUpdate() : null),
  /** Google Play's update screen, or the Play listing when that can't run. */
  startUpdate: async (): Promise<'started' | 'store' | 'none'> => (native ? native.startUpdate() : 'none'),
  /** This app's signing certificate SHA-1 (hex), for Google keys restricted to this app. */
  signingSha1: (): string | null => native?.signingSha1() ?? null,
  openAppInfo: () => native?.openAppInfo(),
  /** Chat names in that app Sideline can open directly (they've had a notification recently). */
  openTargets: (pkg: string): string[] => native?.openTargets(pkg) ?? [],
  debugShape: () => native?.debugShape() ?? '',
  onMessage: (fn: (conversation: string) => void) => native?.addListener('onMessage', (e) => fn(e.conversation)),
};
