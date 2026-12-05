import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { SportEvent } from '../domain/types';
import { eventShareKey } from '../lib/familyShare';
import { extrasError, loadSignups, type SignupItem } from '../lib/teamExtras';
import { useAuth } from './AuthContext';
import { useData } from './DataContext';

/** Who's bringing what to this event, reloaded whenever the screen comes into view. */
export function useSignups(event: SportEvent | undefined) {
  const d = useData();
  const auth = useAuth();
  const teamKey = event ? d.teamKeyOf(event.teamId) : undefined;
  const eventKey = event ? eventShareKey(event) : undefined;
  const ref = teamKey && eventKey ? { teamKey, eventKey, eventStart: event?.start } : undefined;
  const on = !!ref && auth.signedIn;
  const [rows, setRows] = useState<SignupItem[]>([]);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!on || !teamKey || !eventKey) return;
    try {
      setRows(await loadSignups(teamKey, eventKey));
      setError(undefined);
    } catch (e) {
      setError(extrasError(e));
    } finally {
      setLoaded(true);
    }
  }, [on, teamKey, eventKey]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  return { rows, error, loaded, reload, ref, on, me: auth.session?.user.id };
}
