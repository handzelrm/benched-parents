import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { secretsFrom } from '../lib/teamsnapAuth';
import { checkResult, claimToken, isRepeat, onOAuthResult } from '../lib/oauthReturn';
import { useData } from '../store/DataContext';
import { C } from '../theme';

/** Fallback for when Android restarted Benched Parents while the TeamSnap sign-in page was open. */
export default function OAuthReturn() {
  const d = useData();
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!d.ready) return;
    return onOAuthResult((raw) => {
      if (isRepeat(raw)) return router.replace('/family');
      const r = checkResult(raw);
      if (r.error) return setErr(r.error);
      if (!r.accessToken) return setErr('Sign-in timed out. Please tap Sign in with TeamSnap again.');
      if (!claimToken(r.accessToken)) return router.replace('/family');
      d.addAccount('teamsnap', 'TeamSnap', { mode: 'api' }, secretsFrom({ access_token: r.accessToken, expires_in: r.expiresIn }))
        .then(() => router.replace('/family'))
        .catch((e) => setErr(String(e?.message ?? e)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.ready]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
      {err ? (
        <>
          <Text style={{ color: C.danger, textAlign: 'center', fontSize: 16 }}>{err}</Text>
          <Button title="Back to TeamSnap sign-in" onPress={() => router.replace('/connect/teamsnap')} />
        </>
      ) : (
        <>
          <ActivityIndicator />
          <Text style={{ color: C.sub }}>Connecting TeamSnap…</Text>
        </>
      )}
    </View>
  );
}
