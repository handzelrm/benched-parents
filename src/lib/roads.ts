import { Platform } from 'react-native';
import { NotificationCapture } from '../../modules/sideline-notifications';
import type { LatLng } from './leaveBy';

/**
 * Road drive times from Google's Routes API (typical traffic-free time, the "Basic" request).
 * The key in EXPO_PUBLIC_GOOGLE_MAPS_KEY is restricted in Google Cloud to the Routes API and to
 * this app's package and signing certificates, so it's safe to ship in the app. Home is rounded
 * to ~100 m before it's sent; nothing else about you is.
 */
const KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY;
const URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

export const roadTimesAvailable = () => !!KEY;

export interface RoadDrive { minutes: number; km: number }

/** "12345s" → seconds. */
export const parseDuration = (d: string | undefined) => (d && /^\d+(\.\d+)?s$/.test(d) ? parseFloat(d) : undefined);

/** The drive from home to a rink by road, or undefined if Google can't say (no key, offline, no route). */
export async function roadDrive(from: LatLng, to: LatLng): Promise<RoadDrive | undefined> {
  if (!KEY) return undefined;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': KEY,
    'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
  };
  if (Platform.OS === 'android') {
    headers['X-Android-Package'] = 'app.benchedparents';
    const sha = NotificationCapture.signingSha1();
    if (sha) headers['X-Android-Cert'] = sha;
  }
  const point = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const res = await fetch(URL, {
    method: 'POST', headers,
    body: JSON.stringify({ origin: point(from), destination: point(to), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
  });
  if (!res.ok) {
    console.log(`[roads] Routes API ${res.status}`);
    return undefined;
  }
  const route = ((await res.json()) as { routes?: { duration?: string; distanceMeters?: number }[] }).routes?.[0];
  const secs = parseDuration(route?.duration);
  if (secs === undefined || route?.distanceMeters === undefined) return undefined;
  return { minutes: secs / 60, km: route.distanceMeters / 1000 };
}
