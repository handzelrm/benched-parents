import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_GEAR, readLists, type GearLists } from '../lib/gear';
import { supabase } from '../lib/supabase';

const LOCAL_KEY = 'sideline:gear';
const LISTS = '_lists';
const PULL_MS = 5 * 60 * 1000;

interface Local { lists: GearLists; checked: Record<string, string[]> }

/**
 * Gear lists and what's packed per event. Shared with the co-parent when the family is shared
 * (family_gear, 0007); kept on this phone otherwise.
 */
export function useGear(familyId: string | undefined) {
  const [lists, setLists] = useState<GearLists>(DEFAULT_GEAR);
  const [checked, setChecked] = useState<Record<string, string[]>>({});
  const shared = !!familyId && !!supabase;

  const pull = useCallback(async () => {
    if (!shared) {
      const raw = await AsyncStorage.getItem(LOCAL_KEY);
      const l: Partial<Local> = raw ? JSON.parse(raw) : {};
      setLists(readLists(l.lists));
      setChecked(l.checked ?? {});
      return;
    }
    const { data, error } = await supabase!.from('family_gear').select('key, data');
    if (error) return; // 0007 not run yet: keep what's on screen
    const rows = (data ?? []) as { key: string; data: unknown }[];
    setLists(readLists(rows.find((r) => r.key === LISTS)?.data));
    setChecked(Object.fromEntries(rows.filter((r) => r.key !== LISTS && Array.isArray(r.data)).map((r) => [r.key, r.data as string[]])));
  }, [shared]);

  useEffect(() => {
    // Loads from storage or the server (external systems); results arrive asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    pull().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') pull().catch(() => {}); });
    const timer = setInterval(() => pull().catch(() => {}), PULL_MS);
    return () => { sub.remove(); clearInterval(timer); };
  }, [pull]);

  const saveLocal = (next: Local) => AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(next)).catch(() => {});
  const write = async (key: string, value: unknown) => {
    if (!shared) return;
    const { error } = await supabase!.from('family_gear').upsert({ key, data: value, updated_at: new Date().toISOString() }, { onConflict: 'family_id,key' });
    if (error) throw error;
  };

  const togglePacked = useCallback(async (eventKey: string, item: string) => {
    const cur = checked[eventKey] ?? [];
    const next = cur.includes(item) ? cur.filter((x) => x !== item) : [...cur, item];
    const all = { ...checked, [eventKey]: next };
    setChecked(all);
    if (shared) await write(eventKey, next); else await saveLocal({ lists, checked: all });
  }, [checked, lists, shared]); // eslint-disable-line react-hooks/exhaustive-deps

  const setGearList = useCallback(async (kind: keyof GearLists, items: string[]) => {
    const next = { ...lists, [kind]: items.slice(0, 30) };
    setLists(next);
    if (shared) await write(LISTS, next); else await saveLocal({ lists: next, checked });
  }, [checked, lists, shared]); // eslint-disable-line react-hooks/exhaustive-deps

  return { gearLists: lists, gearPacked: checked, togglePacked, setGearList };
}
