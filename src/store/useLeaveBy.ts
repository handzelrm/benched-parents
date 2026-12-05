import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SportEvent } from '../domain/types';
import { DEFAULT_LEAVE, driveFor, leavePlan, readLeavePrefs, type LatLng, type LeavePlan, type LeavePrefs } from '../lib/leaveBy';
import { rinkKey } from '../lib/rinks';

const PREFS_KEY = 'sideline:leave:prefs';
const DRIVE_KEY = 'sideline:leave:drive';
const COORDS_KEY = 'sideline:leave:coords';

/**
 * Leave-by settings, drive times you set per rink, and rink locations looked up from their
 * addresses. Home is a location you set once; it never leaves this phone.
 */
export function useLeaveBy(events: SportEvent[]) {
  const [prefs, setPrefsState] = useState<LeavePrefs>(DEFAULT_LEAVE);
  const [drive, setDriveState] = useState<Record<string, number>>({});
  const [coords, setCoords] = useState<Record<string, LatLng | null>>({});
  const [loaded, setLoaded] = useState(false);
  const looking = useRef(new Set<string>());

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(PREFS_KEY), AsyncStorage.getItem(DRIVE_KEY), AsyncStorage.getItem(COORDS_KEY)])
      .then(([p, dr, c]) => {
        setPrefsState(readLeavePrefs(p));
        setDriveState(dr ? JSON.parse(dr) : {});
        setCoords(c ? JSON.parse(c) : {});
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

  /** Uses where the phone is now as home. Returns false if location isn't allowed or not found. */
  const setHomeHere = useCallback(async (): Promise<boolean> => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return false;
    const pos = (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60000 }))
      ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    if (!pos) return false;
    // Rounded to ~100 m: plenty for drive estimates.
    setPrefs({ home: { lat: Math.round(pos.coords.latitude * 1000) / 1000, lng: Math.round(pos.coords.longitude * 1000) / 1000 } });
    return true;
  }, [setPrefs]);

  // With home set, look up where upcoming rinks are (once each) for drive estimates.
  const home = prefs.home;
  useEffect(() => {
    if (!home || !loaded) return;
    const soon = Date.now() + 21 * 86400000;
    const todo = new Map<string, string>();
    for (const e of events) {
      const k = rinkKey(e.location);
      if (k && e.location && !(k in coords) && !looking.current.has(k) && new Date(e.start).getTime() < soon) todo.set(k, e.location);
    }
    if (!todo.size) return;
    (async () => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) return;
      const found: Record<string, LatLng | null> = {};
      for (const [k, address] of [...todo].slice(0, 10)) {
        looking.current.add(k);
        try {
          const r = await Location.geocodeAsync(address);
          found[k] = r[0] ? { lat: r[0].latitude, lng: r[0].longitude } : null;
        } catch {
          found[k] = null;
        }
      }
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

  return { leavePrefs: prefs, setLeavePrefs: setPrefs, rinkDrive: drive, setRinkDrive: setDrive, setHomeHere, leavePlanFor: planFor, leaveLoaded: loaded };
}
