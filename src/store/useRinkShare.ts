import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { RinkRating } from '../lib/rinks';
import { loadCommunityRatings, uploadRating, type CommunityRating } from '../lib/rinkShare';

const UPLOADED_KEY = 'sideline:rinks:uploaded:';

/**
 * Keeps this parent's rink stars uploaded (retrying ratings made while offline or signed out) and
 * holds everyone's averages for the rinks on screen.
 */
export function useRinkShare(ratings: Record<string, RinkRating>, userId: string | undefined, ready: boolean) {
  const signedIn = !!userId;
  const [community, setCommunity] = useState<Record<string, CommunityRating>>({});
  const uploaded = useRef<Record<string, string> | null>(null);
  const busy = useRef(false);
  useEffect(() => { uploaded.current = null; }, [userId]);

  const loadCommunity = useCallback(async (keys: string[]) => {
    if (!signedIn || !keys.length) return;
    try {
      const got = await loadCommunityRatings(keys);
      setCommunity((c) => {
        const next = { ...c };
        for (const k of keys) { if (got[k]) next[k] = got[k]; else delete next[k]; }
        return next;
      });
    } catch { /* offline: keep what we had */ }
  }, [signedIn]);

  const upload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!userId) return;
      uploaded.current ??= JSON.parse((await AsyncStorage.getItem(UPLOADED_KEY + userId)) ?? '{}') as Record<string, string>;
      const done = uploaded.current!;
      const sent: string[] = [];
      for (const [key, r] of Object.entries(ratings)) {
        if (done[key] === r.updatedAt) continue;
        try { await uploadRating(key, r); done[key] = r.updatedAt; sent.push(key); } catch { break; /* offline or server not ready: try later */ }
      }
      if (sent.length) {
        await AsyncStorage.setItem(UPLOADED_KEY + userId, JSON.stringify(done));
        await loadCommunity(sent);
      }
    } finally {
      busy.current = false;
    }
  }, [ratings, userId, loadCommunity]);

  useEffect(() => {
    if (!signedIn || !ready) return;
    const t = setTimeout(() => { upload().catch(() => {}); }, 1500);
    // Retry what didn't go up (offline, signed out) when Benched Parents comes back to the front.
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') upload().catch(() => {}); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [signedIn, ready, upload]);


  return { community, loadCommunity };
}
