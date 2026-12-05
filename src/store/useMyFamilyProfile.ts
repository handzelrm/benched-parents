import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { loadMyProfile, profileError, type FamilyProfile } from '../lib/familyProfile';
import { useAuth } from './AuthContext';
import { useData } from './DataContext';

/** Your family's profile (yours or your co-parent's), reloaded whenever the screen comes into view. */
export function useMyFamilyProfile() {
  const auth = useAuth();
  const d = useData();
  const me = auth.session?.user.id;
  const ids = [...new Set([...(me ? [me] : []), ...(d.family?.members ?? []).map((m) => m.userId)])];
  const idKey = ids.join(',');
  const [profile, setProfile] = useState<FamilyProfile | undefined>();
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!idKey) return;
    try {
      setProfile(await loadMyProfile(idKey.split(',')));
      setError(undefined);
    } catch (e) {
      setError(profileError(e));
    } finally {
      setLoaded(true);
    }
  }, [idKey]);

  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { profile, error, loaded, reload };
}
