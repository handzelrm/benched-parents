import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

/**
 * Benched Parents' account server (Supabase). The project address and its public ("anon" or
 * "publishable") key come from .env: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY.
 * The public key is meant to ship in the app; the database's row rules decide what it can do.
 * Without them, accounts are off and Benched Parents works as before.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** Where email links (confirm sign-up, reset password) send people back into the app. */
export const AUTH_REDIRECT = 'sideline://auth-callback';

export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, {
      auth: {
        storage: AsyncStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export const accountsEnabled = !!supabase;

// Refresh the sign-in only while the app is open (Supabase's advice for React Native).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * Whether Google sign-in is turned on for the project (Supabase → Authentication → Providers →
 * Google). Checked before opening the browser, so a project without it gets a plain message
 * instead of Supabase's error page. Undefined if the server couldn't be reached.
 */
export async function googleSignInEnabled(): Promise<boolean | undefined> {
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    if (!r.ok) return undefined;
    const j = (await r.json()) as { external?: Record<string, boolean> };
    return !!j.external?.google;
  } catch {
    return undefined;
  }
}
