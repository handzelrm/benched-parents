import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * TeamSnap sign-in tokens. Benched Parents first tries OAuth "authorization code + PKCE", which returns
 * a refresh token so Benched Parents can renew the sign-in without asking. If TeamSnap won't exchange the
 * code (its public docs are gone, so this is found out by trying), Benched Parents remembers that and uses
 * the implicit flow instead, which needs a new sign-in whenever the token expires.
 */

export const TEAMSNAP_TOKEN_ENDPOINT = 'https://auth.teamsnap.com/oauth/token';
const MODE_KEY = 'sideline:teamsnap:authMode';

export type AuthMode = 'code' | 'token';

export interface TeamSnapSecrets extends Record<string, string> {
  accessToken: string;
}

export async function getAuthMode(): Promise<AuthMode> {
  return (await AsyncStorage.getItem(MODE_KEY)) === 'token' ? 'token' : 'code';
}

export async function setAuthMode(mode: AuthMode) {
  await AsyncStorage.setItem(MODE_KEY, mode);
}

/** Secrets from a token response; [now] is for tests. */
export function secretsFrom(
  r: { access_token?: string; refresh_token?: string; expires_in?: number | string },
  now = Date.now(),
): TeamSnapSecrets {
  if (!r.access_token) throw new Error('TeamSnap did not return a sign-in token.');
  const out: TeamSnapSecrets = { accessToken: r.access_token };
  if (r.refresh_token) out.refreshToken = r.refresh_token;
  const exp = Number(r.expires_in);
  if (exp > 0) out.expiresAt = String(now + exp * 1000);
  return out;
}

async function tokenRequest(params: Record<string, string>): Promise<TeamSnapSecrets> {
  const res = await fetch(TEAMSNAP_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(params).toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error_description ?? body.error ?? `TeamSnap sign-in returned ${res.status}.`);
  return secretsFrom(body);
}

export function exchangeCode(code: string, codeVerifier: string, redirectUri: string, clientId: string) {
  return tokenRequest({ grant_type: 'authorization_code', code, code_verifier: codeVerifier, redirect_uri: redirectUri, client_id: clientId });
}

export async function refreshSecrets(secrets: Record<string, string>, clientId: string): Promise<TeamSnapSecrets> {
  if (!secrets.refreshToken) throw new Error('No refresh token.');
  const next = await tokenRequest({ grant_type: 'refresh_token', refresh_token: secrets.refreshToken, client_id: clientId });
  // Some servers don't rotate refresh tokens; keep the old one then.
  return { ...next, refreshToken: next.refreshToken ?? secrets.refreshToken };
}

/** True when the token is known to expire within [marginMs]. */
export function expiresSoon(secrets: Record<string, string>, now = Date.now(), marginMs = 60_000): boolean {
  const at = Number(secrets.expiresAt);
  return at > 0 && at - marginMs <= now;
}
