import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { NotificationCapture, type FoundAddress } from '../../modules/sideline-notifications';
import type { SportEvent } from '../domain/types';
import { DEFAULT_LEAVE, driveFor, geocodeQuery, hasAddress, leavePlan, pickRinkMatch, placeLine, type RinkSpot, readLeavePrefs, type Home, type LeavePlan, type LeavePrefs } from '../lib/leaveBy';
import { roadDrive, roadTimesAvailable } from '../lib/roads';
import { rinkKey } from '../lib/rinks';

const PREFS_KEY = 'sideline:leave:prefs';
const DRIVE_KEY = 'sideline:leave:drive';
// v4 (1.2.2): rinks are looked up without the sheet number, and a near-home match counts only when
// it's named after the rink; older lookups are redone.
const COORDS_KEY = 'sideline:leave:coords4';
const OLD_COORDS_KEYS = ['sideline:leave:coords', 'sideline:leave:coords2', 'sideline:leave:coords3'];

/** Rounded to ~100 m: plenty for drive estimates. */
const round = (n: number) => Math.round(n * 1000) / 1000;

/** "City, ST" around a point, from the phone's geocoder; undefined if it can't tell. */
async function areaAround(lat: number, lng: number): Promise<string | undefined> {
  try {
    if (Platform.OS === 'android') return (await NotificationCapture.areaAround(lat, lng)) ?? undefined;
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const town = a?.city ?? a?.subregion ?? undefined;
    const region = a?.region ?? undefined;
    return [town, region].filter(Boolean).join(', ') || undefined;
  } catch {
    return undefined;
  }
}

/** What an address lookup matched, before it's saved as home. */
export interface HomeMatch { lat: number; lng: number; street?: string; name?: string; place: string; area?: string }

async function findAddress(address: string): Promise<HomeMatch | undefined> {
  let a: FoundAddress | null | undefined;
  if (Platform.OS === 'android') a = await NotificationCapture.findAddress(address);
  else {
    const [r] = await Location.geocodeAsync(address);
    if (r) {
      const [d] = await Location.reverseGeocodeAsync({ latitude: r.latitude, longitude: r.longitude }).catch(() => []);
      a = { lat: r.latitude, lng: r.longitude, street: d?.street && d?.streetNumber ? `${d.streetNumber} ${d.street}` : d?.street,
        city: d?.city ?? d?.subregion, state: d?.region, zip: d?.postalCode, name: d?.name };
    }
  }
  if (!a) return undefined;
  const city = a.city ?? undefined, state = a.state ?? undefined;
  return {
    lat: a.lat, lng: a.lng, street: a.street ?? undefined, name: a.name ?? undefined,
    place: placeLine(a),
    area: placeLine({ city, state }) || undefined,
  };
}

/** Where a rink is: its address, or for a name-only rink the best of near-home and anywhere (see pickRinkMatch). */
async function locateRink(location: string, area: string | undefined): Promise<RinkSpot | undefined> {
  const spot = (m: HomeMatch | undefined) => (m ? { lat: m.lat, lng: m.lng, place: m.area } : undefined);
  if (hasAddress(location)) return spot(await findAddress(geocodeQuery(location)));
  const nearHome = area ? await findAddress(geocodeQuery(location, area)) : undefined;
  const anywhere = await findAddress(geocodeQuery(location));
  return spot(pickRinkMatch(location, nearHome, anywhere));
}

/**
 * Leave-by settings, drive times you set per rink, and rink locations looked up from their
 * addresses. Home is a location you set once; it never leaves this phone.
 */
export function useLeaveBy(events: SportEvent[]) {
  const [prefs, setPrefsState] = useState<LeavePrefs>(DEFAULT_LEAVE);
  const [drive, setDriveState] = useState<Record<string, number>>({});
  const [coords, setCoords] = useState<Record<string, RinkSpot | null>>({});
  const [loaded, setLoaded] = useState(false);
  const looking = useRef(new Set<string>());

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(PREFS_KEY), AsyncStorage.getItem(DRIVE_KEY), AsyncStorage.getItem(COORDS_KEY)])
      .then(([p, dr, c]) => {
        setPrefsState(readLeavePrefs(p));
        setDriveState(dr ? JSON.parse(dr) : {});
        setCoords(c ? JSON.parse(c) : {});
        AsyncStorage.multiRemove(OLD_COORDS_KEYS).catch(() => {});
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const setPrefs = useCallback((patch: Partial<LeavePrefs>) => {
    setPrefsState((p) => {
      const next = { ...p, ...patch, early: { ...p.early, ...(patch.early ?? {}) } };
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const setDrive = useCallback((key: string, minutes: number | undefined) => {
    setDriveState((d) => {
      const next = { ...d };
      if (minutes === undefined) delete next[key]; else next[key] = minutes;
      AsyncStorage.setItem(DRIVE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  /** New home: rink lookups that used the old home's area are redone. */
  const applyHome = useCallback((home: Home) => {
    setPrefs({ home });
    looking.current.clear();
    setCoords({});
    AsyncStorage.removeItem(COORDS_KEY).catch(() => {});
  }, [setPrefs]);

  /** Uses where the phone is now as home. Returns false if location isn't allowed or not found. */
  const setHomeHere = useCallback(async (): Promise<boolean> => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return false;
    const pos = (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60000 }))
      ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    if (!pos) return false;
    const lat = round(pos.coords.latitude), lng = round(pos.coords.longitude);
    applyHome({ lat, lng, label: 'Current location', area: await areaAround(lat, lng) });
    return true;
  }, [applyHome]);

  /** Looks a typed address up without saving it, so it can be checked first. */
  const findHomeAddress = useCallback(async (address: string): Promise<HomeMatch | undefined> => {
    const a = address.trim();
    return a ? findAddress(a) : undefined;
  }, []);

  /** Saves a looked-up address as home. */
  const setHomeMatch = useCallback((m: HomeMatch, typed: string) => {
    const label = [m.street ?? typed.trim(), m.place].filter(Boolean).join(', ');
    applyHome({ lat: round(m.lat), lng: round(m.lng), label, area: m.area });
  }, [applyHome]);

  // With home set, look up where upcoming rinks are (once each) for drive estimates.
  const home = prefs.home;
  useEffect(() => {
    if (!home || !loaded) return;
    const soon = Date.now() + 60 * 86400000;
    const todo = new Map<string, string>();
    for (const e of events) {
      const k = rinkKey(e.location);
      const needsRoad = roadTimesAvailable() && !!coords[k ?? ''] && !coords[k ?? '']?.road;
      if (k && e.location && (!(k in coords) || needsRoad) && !looking.current.has(k) && new Date(e.start).getTime() < soon) todo.set(k, e.location);
    }
    if (!todo.size) return;
    (async () => {
      const found: Record<string, RinkSpot> = {};
      for (const [k, address] of [...todo].slice(0, 25)) {
        looking.current.add(k);
        try {
          const r = coords[k] ?? await locateRink(address, home.area);
          if (r) {
            // Road time from Google when available; the straight-line estimate otherwise.
            const road = r.road ?? await roadDrive(home, r).catch(() => undefined);
            found[k] = road ? { ...r, road } : r;
          }
        } catch {
          // Not found or no network: tried again next time the app starts.
        }
      }
      if (!Object.keys(found).length) return;
      setCoords((c) => {
        const next = { ...c, ...found };
        AsyncStorage.setItem(COORDS_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    })().catch(() => {});
  }, [home, loaded, events, coords]);

  const planFor = useCallback((e: SportEvent): LeavePlan | undefined => {
    if (e.allDay) return undefined;
    return leavePlan(e, prefs, driveFor(rinkKey(e.location), prefs, drive, coords));
  }, [prefs, drive, coords]);

  return { leavePrefs: prefs, setLeavePrefs: setPrefs, rinkDrive: drive, setRinkDrive: setDrive, setHomeHere, findHomeAddress, setHomeMatch, leavePlanFor: planFor, leaveLoaded: loaded };
}
