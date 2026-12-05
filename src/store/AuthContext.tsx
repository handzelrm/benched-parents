import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_LOCK_AFTER, lockAfterMs, shouldRelock, type LockAfter } from '../lib/accountRules';
import { AUTH_REDIRECT, accountsEnabled, supabase } from '../lib/supabase';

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

  const finishEmailLink = useCallback(async (code: string) => {
    const { error } = await need().auth.exchangeCodeForSession(code);
    if (error) throw error;
    setLocked(false);
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await need().auth.updateUser({ password });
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

  return {
    enabled: accountsEnabled, ready, session, signedIn: !!session, email: session?.user.email, username,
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
