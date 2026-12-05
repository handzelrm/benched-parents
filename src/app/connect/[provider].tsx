import { KeyboardScrollView } from '../../components/KeyboardScrollView';
import * as AuthSession from 'expo-auth-session';
import * as Clipboard from 'expo-clipboard';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card } from '../../components/ui';
import { PROVIDER_LABEL, type ProviderId } from '../../domain/types';
import { addLinks, extractCalendarLinks } from '../../lib/calendarLinks';
import { normalizeFeedUrl, parseCalendarName } from '../../lib/ics';
import { guessKids } from '../../lib/kidGuess';
import { checkResult, claimToken, expectState, isRepeat, onOAuthResult, type OAuthResult } from '../../lib/oauthReturn';
import { exchangeCode, getAuthMode, secretsFrom, setAuthMode, type AuthMode } from '../../lib/teamsnapAuth';
import { TEAMSNAP_AUTH } from '../../providers/teamsnap';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

WebBrowser.maybeCompleteAuthSession();

const HOW_TO: Record<string, string[]> = {
  gamechanger: [
    'Open GameChanger and go to the team.',
    'Tap Schedule, then the calendar-sync (or "Sync to Calendar") option.',
    'If Android asks which app to open it with, pick Benched Parents. Otherwise copy the link and tap Paste link below.',
  ],
  teamsnap: [
    'In TeamSnap, open the team and go to Schedule.',
    'Choose "Sync Calendar" / "Export". If Android asks which app to open it with, pick Benched Parents.',
    'Otherwise copy the subscription (webcal) link and tap Paste link below. Repeat for each team.',
  ],
  ics: ['Paste any team calendar subscription link (webcal:// or https://…ics) — league sites, school athletics, etc.'],
};

export default function Connect() {
  const { provider, reauth, link } = useLocalSearchParams<{ provider: ProviderId; reauth?: string; link?: string }>();
  const [useFeed, setUseFeed] = useState(provider !== 'teamsnap' || !!link);
  const title = reauth ? 'Sign in again' : provider === 'ics' ? 'Add calendar link' : `Connect ${PROVIDER_LABEL[provider] ?? ''}`;

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Stack.Screen options={{ title }} />
      {provider === 'teamsnap' && !useFeed && <TeamSnapOAuth reauth={reauth} onUseFeed={() => setUseFeed(true)} />}
      {useFeed && <FeedForm provider={provider} link={link} />}
      {provider === 'gamechanger' && (
        <Text style={s.note}>
          GameChanger doesn't offer a public API, so Benched Parents reads each team's schedule from its calendar link.
          Team chat opens in the GameChanger app.
        </Text>
      )}
    </KeyboardScrollView>
  );
}

function TeamSnapOAuth({ onUseFeed, reauth }: { onUseFeed: () => void; reauth?: string }) {
  const d = useData();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [tried, setTried] = useState(false);
  const working = useRef(false);
  useEffect(() => { getAuthMode().then(setMode); }, []);
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'sideline', path: 'oauth' });
  const code = mode !== 'token';
  const [request, response, prompt] = AuthSession.useAuthRequest(
    {
      clientId: TEAMSNAP_AUTH.clientId, scopes: TEAMSNAP_AUTH.scopes, redirectUri,
      responseType: code ? AuthSession.ResponseType.Code : AuthSession.ResponseType.Token, usePKCE: code,
    },
    { authorizationEndpoint: TEAMSNAP_AUTH.authorizationEndpoint, tokenEndpoint: TEAMSNAP_AUTH.tokenEndpoint },
  );

  /** TeamSnap refused the renewable sign-in: remember that and use the basic one from now on. */
  const fallBackToBasic = (why: string) => {
    setAuthMode('token');
    setMode('token');
    setTried(false);
    working.current = false;
    setBusy(false);
    setErr(`${why} Tap Sign in with TeamSnap again.`);
  };

  // One finish path for both platforms: iOS returns through `response`,
  // Android through the deep link caught in +native-intent.
  const finish = async (raw: OAuthResult) => {
    if (code && raw.error && /unsupported_response_type|invalid_request|unauthorized_client/i.test(raw.error)) {
      return fallBackToBasic("TeamSnap didn't accept Benched Parents' renewable sign-in.");
    }
    if (working.current || isRepeat(raw)) return; // the same return link, delivered a second way
    const r = checkResult(raw);
    if (r.error || !(r.accessToken || r.code)) { setBusy(false); setErr(r.error ?? 'Sign-in failed.'); return; }
    if (!claimToken((r.accessToken ?? r.code)!)) return;
    working.current = true;
    setBusy(true);
    setErr('');
    let secrets: Record<string, string>;
    try {
      if (r.code) {
        if (!request?.codeVerifier) throw new Error('Sign-in timed out. Please tap Sign in with TeamSnap again.');
        try {
          secrets = await exchangeCode(r.code, request.codeVerifier, redirectUri, TEAMSNAP_AUTH.clientId);
        } catch {
          return fallBackToBasic("TeamSnap didn't finish Benched Parents' renewable sign-in.");
        }
      } else {
        secrets = secretsFrom({ access_token: r.accessToken, expires_in: r.expiresIn });
      }
      const renews = secrets.refreshToken ? '1' : '';
      if (reauth) await d.updateSecrets(reauth, secrets, { renews });
      else await d.addAccount('teamsnap', 'TeamSnap', { mode: 'api', renews }, secrets);
      router.back();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  useEffect(() => onOAuthResult(finish));

  useEffect(() => {
    // Responds to the browser sign-in finishing (an external event), not to render state.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (response?.type === 'success') {
      finish({ accessToken: response.params.access_token, code: response.params.code, expiresIn: response.params.expires_in, state: response.params.state });
    } else if (response?.type === 'error') {
      finish({ error: response.params?.error ?? response.error?.message ?? 'Sign-in failed.' });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  const start = () => {
    setErr('');
    setTried(true);
    expectState(request?.state);
    prompt();
  };

  const configured = !!TEAMSNAP_AUTH.clientId;
  return (
    <Card>
      <Text style={s.h}>{reauth ? 'Sign in to TeamSnap again' : 'Sign in with TeamSnap'}</Text>
      <Text style={s.body}>
        {reauth
          ? 'Your TeamSnap sign-in expired. Signing in again keeps your teams, kids and settings as they are.'
          : 'Brings in every team on your account, with schedules and RSVPs. Kids are matched from your team rosters.'}
      </Text>
      {configured ? (
        <Button title={busy ? 'Connecting…' : 'Sign in with TeamSnap'} disabled={!request || !mode || busy} onPress={start} />
      ) : (
        <Text style={s.warn}>
          TeamSnap sign-in isn't configured in this build (missing EXPO_PUBLIC_TEAMSNAP_CLIENT_ID). Use a calendar link for now.
        </Text>
      )}
      {busy && <ActivityIndicator />}
      {!!err && <Text style={{ color: C.danger }}>{err}</Text>}
      {code && tried && !busy && (
        <Pressable onPress={() => fallBackToBasic('Switched to the basic sign-in.')}>
          <Text style={s.link}>TeamSnap showed an error? Use the basic sign-in</Text>
        </Pressable>
      )}
      {!reauth && <Pressable onPress={onUseFeed}><Text style={s.link}>Use a calendar link instead</Text></Pressable>}
    </Card>
  );
}

interface FeedRow {
  url: string;
  name: string;
  kidIds: string[];
  status: 'ok' | 'error' | 'duplicate';
  error?: string;
}

/** Paste one or many calendar links; each is checked, named from the feed, and matched to a kid. */
function FeedForm({ provider, link }: { provider: ProviderId; link?: string }) {
  const d = useData();
  const [text, setText] = useState(link ?? '');
  const [rows, setRows] = useState<FeedRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const links = extractCalendarLinks(text);
  const existing = new Set(d.accounts.map((a) => normalizeFeedUrl(a.config.feedUrl ?? '')).filter(Boolean));

  const check = async (toCheck = links) => {
    setBusy(true); setErr('');
    const out = await Promise.all(toCheck.map(async (url, i): Promise<FeedRow> => {
      if (existing.has(normalizeFeedUrl(url))) return { url, name: '', kidIds: [], status: 'duplicate' };
      try {
        const res = await fetch(normalizeFeedUrl(url));
        const body = res.ok ? await res.text() : '';
        if (!body.includes('BEGIN:VCALENDAR')) throw new Error("This link didn't return a calendar.");
        const name = parseCalendarName(body) ?? `${PROVIDER_LABEL[provider]} team ${i + 1}`;
        return { url, name, kidIds: guessKids(name, d.kids, d.teams, d.kidsForTeam), status: 'ok' };
      } catch (e: any) {
        return { url, name: '', kidIds: [], status: 'error', error: String(e?.message ?? e) };
      }
    }));
    setRows(out);
    setBusy(false);
  };

  // Opened from a webcal:// link (another app's "Sync to Calendar"): check it straight away.
  const opened = useRef(link);
  useEffect(() => {
    if (opened.current && d.ready) { const l = extractCalendarLinks(opened.current); opened.current = undefined; if (l.length) check(l); }
  }, [d.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const paste = async () => {
    setErr('');
    const found = extractCalendarLinks(await Clipboard.getStringAsync().catch(() => ''));
    if (!found.length) { setErr("No calendar link on the clipboard. Copy the team's webcal:// link first."); return; }
    const next = addLinks(text, found);
    setText(next);
    check(extractCalendarLinks(next));
  };

  const update = (i: number, patch: Partial<FeedRow>) => setRows((r) => r!.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const good = (rows ?? []).filter((r) => r.status === 'ok' && r.name.trim());

  const save = async () => {
    setBusy(true); setErr('');
    try {
      for (const r of good) {
        await d.addAccount(provider, r.name.trim(), {
          feedUrl: r.url, teamName: r.name.trim(), ...(provider === 'teamsnap' ? { mode: 'feed' } : {}),
        }, {}, r.kidIds);
      }
      router.back();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={s.h}>Add teams by calendar link</Text>
      {(HOW_TO[provider] ?? HOW_TO.ics).map((step, i) => <Text key={i} style={s.body}>{HOW_TO[provider]?.length ? `${i + 1}. ` : ''}{step}</Text>)}
      <Text style={s.label}>Calendar links (one per line, as many as you like)</Text>
      <TextInput style={[s.input, { minHeight: 96, textAlignVertical: 'top', paddingTop: 10 }]} value={text}
        onChangeText={(v) => { setText(v); setRows(null); }} placeholder={'webcal://…\nwebcal://…'} placeholderTextColor={C.faint}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" multiline />

      {!rows && !links.length && <Button title="Paste link" disabled={busy} onPress={paste} />}
      {!rows && !!links.length && (
        <Button title={busy ? 'Checking…' : links.length > 1 ? `Check ${links.length} links` : 'Check link'}
          disabled={busy} onPress={() => check()} />
      )}
      {!!rows && !busy && <Pressable onPress={paste}><Text style={s.link}>Paste another link</Text></Pressable>}

      {rows?.map((r, i) => (
        <View key={r.url} style={s.row}>
          {r.status === 'ok' ? (
            <>
              <TextInput style={s.input} value={r.name} onChangeText={(v) => update(i, { name: v })} placeholder="Team name" placeholderTextColor={C.faint} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {d.kids.map((k) => {
                  const on = r.kidIds.includes(k.id);
                  return (
                    <Pressable key={k.id} onPress={() => update(i, { kidIds: on ? r.kidIds.filter((x) => x !== k.id) : [...r.kidIds, k.id] })}
                      style={[s.chip, { borderColor: k.color, backgroundColor: on ? k.color : 'transparent' }]}>
                      <Text style={{ color: on ? '#fff' : k.color, fontWeight: '700' }}>{k.name}</Text>
                    </Pressable>
                  );
                })}
                {!r.kidIds.length && d.kids.length > 0 && <Text style={s.body}>Couldn't tell whose team this is. Pick one, or set it later.</Text>}
              </View>
            </>
          ) : (
            <Text style={{ color: r.status === 'duplicate' ? C.sub : C.danger }} numberOfLines={3}>
              {r.status === 'duplicate' ? 'Already added: ' : `${r.error} `}{r.url}
            </Text>
          )}
        </View>
      ))}

      {!!err && <Text style={{ color: C.danger }}>{err}</Text>}
      {!!rows && (good.length > 0 || busy) && (
        <Button title={busy ? 'Adding…' : good.length === 1 ? 'Add team' : `Add ${good.length} teams`} disabled={!good.length || busy} onPress={save} />
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  h: { fontSize: 18, fontWeight: '800', color: C.text },
  body: { color: C.sub, lineHeight: 20 },
  note: { color: C.sub, fontSize: 13, lineHeight: 19, paddingHorizontal: 4 },
  warn: { color: C.warn, backgroundColor: C.warnSoft, padding: 10, borderRadius: 10, lineHeight: 19 },
  link: { color: C.accent, fontWeight: '700', textAlign: 'center', padding: 6 },
  label: { fontWeight: '700', color: C.text, marginTop: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 16, color: C.text },
  row: { gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  chip: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 5 },
});
