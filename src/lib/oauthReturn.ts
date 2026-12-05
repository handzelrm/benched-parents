/**
 * Catches the `sideline://oauth#access_token=…` link TeamSnap redirects to after sign-in.
 *
 * On iOS the system auth sheet hands the result straight to expo-auth-session. On Android
 * the redirect arrives as a normal deep link, which the router would otherwise try (and fail)
 * to open as a screen. `+native-intent` passes it here instead, and the Connect screen
 * (or the /oauth fallback screen, if Android restarted the app) finishes the sign-in.
 */

export interface OAuthResult {
  accessToken?: string;
  /** Authorization code (code + PKCE flow), exchanged for tokens by the Connect screen. */
  code?: string;
  expiresIn?: string;
  state?: string;
  error?: string;
}

let expectedState: string | null = null;
let pending: OAuthResult | null = null;
const listeners = new Set<(r: OAuthResult) => void>();
const usedTokens = new Set<string>();
/** States of sign-ins already finished: the same return link can arrive twice (deep link + auth session). */
const usedStates = new Set<string>();

export function isOAuthReturn(url: string): boolean {
  return /^sideline:\/\/+oauth\b|^\/?oauth\b/i.test(url);
}

export function parseOAuthUrl(url: string): OAuthResult {
  const i = url.search(/[#?]/);
  const params = new URLSearchParams(i >= 0 ? url.slice(i + 1).replace(/[#?]/g, '&') : '');
  return {
    accessToken: params.get('access_token') ?? undefined,
    code: params.get('code') ?? undefined,
    expiresIn: params.get('expires_in') ?? undefined,
    state: params.get('state') ?? undefined,
    error: params.get('error_description') ?? params.get('error') ?? undefined,
  };
}

export function expectState(state: string | undefined) {
  expectedState = state ?? null;
}

/** Rejects replies we didn't ask for (wrong/missing state) so a stray link can't connect someone else's account. */
export function isRepeat(r: OAuthResult): boolean {
  return !!r.state && usedStates.has(r.state) || !!(r.accessToken ?? r.code) && usedTokens.has((r.accessToken ?? r.code)!);
}

export function checkResult(r: OAuthResult): OAuthResult {
  if (r.error) return r;
  if (!r.accessToken && !r.code) return { error: 'TeamSnap did not return a sign-in token.' };
  if (expectedState && r.state !== expectedState) return { error: 'Sign-in could not be verified. Please try again.' };
  if (!expectedState) return { error: 'Sign-in timed out. Please tap Sign in with TeamSnap again.' };
  return r;
}

/** True the first time a given token (or code) is seen; stops iOS and Android paths both adding the account. */
export function claimToken(token: string): boolean {
  if (usedTokens.has(token)) return false;
  usedTokens.add(token);
  if (expectedState) usedStates.add(expectedState);
  expectedState = null;
  return true;
}

export function deliver(url: string) {
  const r = parseOAuthUrl(url);
  if (listeners.size) listeners.forEach((l) => l(r));
  else pending = r;
}

export function takePending(): OAuthResult | null {
  const r = pending;
  pending = null;
  return r;
}

export function onOAuthResult(fn: (r: OAuthResult) => void): () => void {
  listeners.add(fn);
  const p = takePending();
  if (p) fn(p);
  return () => listeners.delete(fn);
}
