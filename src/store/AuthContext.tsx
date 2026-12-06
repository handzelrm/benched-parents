import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as LocalAuthentication from 'expo-local-authentication';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_LOCK_AFTER, isGeneratedUsername, lockAfterMs, parseAuthLink, shouldRelock, type LockAfter } from '../lib/accountRules';
import { NativeGoogleUnavailable, googleIdToken, nativeGoogleAvailable } from '../lib/googleNative';
import { AUTH_REDIRECT, accountsEnabled, googleSignInEnabled, supabase } from '../lib/supabase';

const BIOMETRIC_KEY = 'sideline:auth:biometric';
const LOCK_AFTER_KEY = 'sideline:auth:lockAfter';
const LAST_EMAIL_KEY = 'sideline:auth:lastEmail';

/**
 * The signed-in Benched Parents account. Sign-in lasts on this phone until the parent signs out: Supabase
 * keeps the session in storage and refreshes it while the app is open. With biometric unlock on,
 * Benched Parents asks for a fingerprint (or face) when it opens and after the chosen time in the
 * background; the account password unlocks it too, without signing out.
 */
function useAuthStore() {
  const [ready, setReady] = useState(!accountsEnabled);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<{ id: string; username: string }>();
  const [biometric, setBiometricState] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockAfter, setLockAfterState] = useState<LockAfter>(DEFAULT_LOCK_AFTER);
  const [lastEmail, setLastEmail] = useState<string>();
  const backgroundedAt = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    (async () => {
      const [{ data }, bio, after, email] = await Promise.all([
        supabase.auth.getSession(), AsyncStorage.getItem(BIOMETRIC_KEY), AsyncStorage.getItem(LOCK_AFTER_KEY), AsyncStorage.getItem(LAST_EMAIL_KEY),
      ]);
      if (!live) return;
      if (after === '5m' || after === '1h' || after === 'restart') setLockAfterState(after);
      if (email) setLastEmail(email);
      const on = bio === '1' && !!data.session;
      setSession(data.session);
      setBiometricState(on);
      setLocked(on); // locked from cold start
      setReady(true);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []);

  // Username from the profile.
  const userId = session?.user.id;
  const username = profile && profile.id === userId ? profile.username : undefined;
  const [profileTry, setProfileTry] = useState(0);
  useEffect(() => {
    if (!supabase || !userId) return;
    supabase.from('profiles').select('username').eq('id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (error) console.warn('Benched Parents: could not load username:', error.message);
        if (data?.username) setProfile({ id: userId, username: data.username });
      });
  }, [userId, profileTry]);
  // Try again when the app comes back, if the username hasn't loaded (say, the network was down).
  useEffect(() => {
    if (username || !userId) return;
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setProfileTry((n) => n + 1); });
    return () => sub.remove();
  }, [username, userId]);

  // Relock after time away.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundedAt.current = Date.now();
      if (state === 'active') {
        if (biometric && session && shouldRelock(backgroundedAt.current, Date.now(), lockAfterMs(lockAfter))) setLocked(true);
        backgroundedAt.current = undefined;
      }
    });
    return () => sub.remove();
  }, [biometric, session, lockAfter]);

  const need = () => { if (!supabase) throw new Error('Accounts are not set up in this build.'); return supabase; };

  const signUp = useCallback(async (email: string, username: string, password: string) => {
    const sb = need();
    const { data: free, error: e1 } = await sb.rpc('username_available', { name: username.trim() });
    if (e1) throw e1;
    if (!free) throw new Error('That username is taken. Pick another.');
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { username: username.trim() }, emailRedirectTo: AUTH_REDIRECT },
    });
    if (error) throw error;
    // Supabase hides whether an email is already registered: such a sign-up returns a user with no identities.
    if (data.user && !data.user.identities?.length) throw new Error('already registered');
    return { needsConfirm: !data.session };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await need().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    setLocked(false);
    setLastEmail(email.trim());
    AsyncStorage.setItem(LAST_EMAIL_KEY, email.trim()).catch(() => {});
  }, []);

  /** Unlocks with the account password, staying signed in (it just checks the password). */
  const unlockWithPassword = useCallback(async (password: string) => {
    const email = session?.user.email;
    if (!email) throw new Error('No account email on this phone. Sign out and sign in again.');
    const { error } = await need().auth.signInWithPassword({ email, password });
    if (error) throw error;
    setLocked(false);
  }, [session]);

  const setLockAfter = useCallback(async (k: LockAfter) => {
    setLockAfterState(k);
    await AsyncStorage.setItem(LOCK_AFTER_KEY, k);
  }, []);

  const signOut = useCallback(async () => {
    await need().auth.signOut();
    setLocked(false);
  }, []);

  const sendReset = useCallback(async (email: string) => {
    const { error } = await need().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${AUTH_REDIRECT}?next=reset` });
    if (error) throw error;
  }, []);

  const resendConfirm = useCallback(async (email: string) => {
    const { error } = await need().auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: AUTH_REDIRECT } });
    if (error) throw error;
  }, []);

  // A link's one-time code can arrive twice (Google sign-in on Android: the browser session and the
  // deep link both get it). Trade each code once and give both callers the same result.
  const exchanges = useRef(new Map<string, Promise<void>>());
  const finishEmailLink = useCallback((code: string) => {
    let p = exchanges.current.get(code);
    if (!p) {
      p = (async () => {
        const { error } = await need().auth.exchangeCodeForSession(code);
        if (error) throw error;
        setLocked(false);
      })();
      exchanges.current.set(code, p);
    }
    return p;
  }, []);

  /**
   * Signs in with Google; a first Google sign-in creates the account. On Android it uses the
   * phone's account picker; otherwise (or without Google Play services) it opens Google's sign-in
   * page in a browser tab through Supabase. Resolves false if the parent backed out.
   */
  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    const sb = need();
    if ((await googleSignInEnabled()) === false) throw new Error('provider is not enabled');
    if (nativeGoogleAvailable()) {
      try {
        const token = await googleIdToken();
        if (!token) return false;
        const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token });
        if (error) throw error;
        setLocked(false);
        return true;
      } catch (e) {
        if (!(e instanceof NativeGoogleUnavailable)) throw e;
      }
    }
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${AUTH_REDIRECT}?next=google`, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
    const r = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT);
    if (r.type !== 'success') return false;
    const link = parseAuthLink(r.url);
    if (link.error) throw new Error(link.error);
    if (!link.code) throw new Error('Google sign-in did not finish. Try again.');
    await finishEmailLink(link.code);
    return true;
  }, [finishEmailLink]);

  /** Picks a new username (Google sign-ups start with a generated one). */
  const changeUsername = useCallback(async (name: string) => {
    const sb = need();
    const id = session?.user.id;
    if (!id) throw new Error('Not signed in.');
    const n = name.trim();
    const { data: free, error: e1 } = await sb.rpc('username_available', { name: n });
    if (e1) throw e1;
    if (!free) throw new Error('That username is taken. Pick another.');
    const { error } = await sb.from('profiles').update({ username: n }).eq('id', id);
    if (error) throw /duplicate|unique/i.test(error.message) ? new Error('That username was just taken. Pick another.') : error;
    setProfile({ id, username: n });
  }, [session]);

  const updatePassword = useCallback(async (password: string) => {
    // has_password lets a Google account that adds a password unlock with it too.
    const { error } = await need().auth.updateUser({ password, data: { has_password: true } });
    if (error) throw error;
  }, []);

  const deleteAccount = useCallback(async () => {
    const sb = need();
    const { error } = await sb.rpc('delete_my_account');
    if (error) throw error;
    await AsyncStorage.removeItem(BIOMETRIC_KEY);
    setBiometricState(false);
    await sb.auth.signOut({ scope: 'local' });
  }, []);

  /** What this phone offers: undefined if no biometrics are set up on it. */
  const biometricLabel = useCallback(async (): Promise<string | undefined> => {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return undefined;
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const finger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
    const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    return finger && face ? 'Fingerprint or face' : face ? 'Face unlock' : 'Fingerprint';
  }, []);

  const prompt = (message: string) => LocalAuthentication.authenticateAsync({
    promptMessage: message, cancelLabel: 'Cancel', biometricsSecurityLevel: 'strong',
  });

  /** Turns biometric unlock on (after a successful scan) or off. */
  const setBiometric = useCallback(async (on: boolean) => {
    if (on) {
      const r = await prompt('Turn on fingerprint unlock for Benched Parents');
      if (!r.success) return false;
    }
    await AsyncStorage.setItem(BIOMETRIC_KEY, on ? '1' : '0');
    setBiometricState(on);
    return true;
  }, []);

  /** Asks for a scan. Resolves undefined when unlocked, else the reason ("user_cancel", "lockout", …). */
  const unlock = useCallback(async (): Promise<string | undefined> => {
    let r = await prompt('Unlock Benched Parents');
    if (!r.success && r.error === 'app_cancel') {
      // A prompt that never finished (shown while the screen was off, say) blocks every new one
      // until it's cancelled: clear it and ask again.
      await LocalAuthentication.cancelAuthenticate().catch(() => {});
      await new Promise((res) => setTimeout(res, 300));
      r = await prompt('Unlock Benched Parents');
    }
    if (r.success) { setLocked(false); return undefined; }
    return r.error;
  }, []);

  // Accounts made with Google have no password until the parent adds one.
  const providers = session?.user.app_metadata?.providers as string[] | undefined;
  const hasPassword = !providers || providers.includes('email') || session?.user.user_metadata?.has_password === true;

  return {
    enabled: accountsEnabled, ready, session, signedIn: !!session, email: session?.user.email, username,
    needsUsername: isGeneratedUsername(username), hasPassword, signInWithGoogle, changeUsername,
    biometric, locked: locked && !!session && biometric, lockAfter, setLockAfter, lastEmail, unlockWithPassword,
    signUp, signIn, signOut, sendReset, resendConfirm, finishEmailLink, updatePassword, deleteAccount,
    biometricLabel, setBiometric, unlock,
  };
}

type Auth = ReturnType<typeof useAuthStore>;
const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuthStore();
  return <Ctx.Provider value={auth}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
