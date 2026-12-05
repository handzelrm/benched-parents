import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { markCarpoolSeen } from '../background/scheduleWatch';
import { boardError, loadBoard, loadContacts, purgeOldPosts, type CarpoolContact, type CarpoolPost } from '../lib/carpoolBoard';

const PURGED_KEY = 'sideline:carpool:purgedAt';

/** At most once a day, ask the server to clear out old posts. */
async function purgeNowAndThen() {
  const last = Number((await AsyncStorage.getItem(PURGED_KEY)) ?? 0);
  if (Date.now() - last < 24 * 3600 * 1000) return;
  await AsyncStorage.setItem(PURGED_KEY, String(Date.now()));
  await purgeOldPosts().catch(() => {});
}

/** The carpool board for these teams, reloaded when Benched Parents comes back to the front. */
export function useCarpoolBoard(teamKeys: string[], enabled: boolean) {
  const [posts, setPosts] = useState<CarpoolPost[]>();
  const [contacts, setContacts] = useState<CarpoolContact[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const keys = teamKeys.join('|');

  const reload = useCallback(async () => {
    if (!enabled || !keys) return;
    setLoading(true);
    try {
      purgeNowAndThen().catch(() => {});
      const list = await loadBoard(keys.split('|'));
      setPosts(list);
      markCarpoolSeen(list).catch(() => {});
      setError(undefined);
      // Shared phone numbers need 0007; the board works without them.
      setContacts(await loadContacts(list.map((p) => p.id)).catch(() => []));
    } catch (e) {
      setError(boardError(e));
    } finally {
      setLoading(false);
    }
  }, [keys, enabled]);

  useEffect(() => {
    // Loads from the server (an external system); results arrive asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => sub.remove();
  }, [reload]);

  return { posts, contacts, error, loading, reload };
}
