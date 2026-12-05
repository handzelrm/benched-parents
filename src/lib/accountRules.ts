/** Sign-up rules and messages, shared by the account screens (and matched by the database). */

export const USERNAME_RE = /^[A-Za-z0-9_.]{3,24}$/;
export const MIN_PASSWORD = 10;

export function usernameProblem(name: string): string | undefined {
  const n = name.trim();
  if (!n) return 'Pick a username.';
  if (n.length < 3) return 'At least 3 characters.';
  if (n.length > 24) return 'At most 24 characters.';
  if (!USERNAME_RE.test(n)) return 'Letters, numbers, dots and underscores only.';
  return undefined;
}

/** The placeholder name an account gets when it was made without one (Google sign-up, dashboard): see migration 0009. */
export const isGeneratedUsername = (name: string | undefined) => !!name && /^user_[0-9a-f]{8,10}$/.test(name);

export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

/** Why a password isn't good enough, or undefined. Length matters most; obvious ones are refused. */
export function passwordProblem(pw: string, context: string[] = []): string | undefined {
  if (pw.length < MIN_PASSWORD) return `At least ${MIN_PASSWORD} characters.`;
  if (/^(.)\1+$/.test(pw)) return "Don't repeat one character.";
  const lower = pw.toLowerCase();
  if (['password', '1234567890', 'qwertyuiop', 'sideline'].some((w) => lower.includes(w))) return 'Too easy to guess.';
  if (context.some((c) => c.length >= 3 && lower.includes(c.toLowerCase()))) return "Don't use your username or email in it.";
  return undefined;
}

/** Supabase's error messages, in plain words. */
export function friendlyAuthError(e: unknown): string {
  const msg = (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)) || '';
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials')) return "That email and password don't match.";
  if (m.includes('email not confirmed')) return 'Confirm your email first: open the link we sent you.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'There is already an account with that email. Sign in, or reset the password.';
  if (m.includes('database error saving new user')) return 'That username was just taken. Pick another.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a few minutes and try again.';
  if (m.includes('pwned') || m.includes('leaked') || m.includes('weak')) return 'That password has shown up in data leaks. Pick a different one.';
  if (m.includes('same password') || m.includes('different from the old')) return 'Pick a password different from your old one.';
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) return "Google sign-in isn't turned on for Benched Parents yet. Use your email and password.";
  if (m.includes('access_denied') || m.includes('access denied')) return 'Google sign-in was cancelled.';
  if (m.includes('network') || m.includes('fetch')) return "Couldn't reach Benched Parents' server. Check your connection.";
  return msg || 'Something went wrong.';
}

/**
 * The email link back into the app: "sideline://auth-callback?next=reset&code=…". Returns the
 * one-time code, whether it's a password reset, and any error Supabase put in the link.
 */
export function parseAuthLink(link: string): { code?: string; reset: boolean; google: boolean; error?: string } {
  const q = link.includes('?') ? link.slice(link.indexOf('?') + 1).split('#')[0] : '';
  const hash = link.includes('#') ? link.slice(link.indexOf('#') + 1) : '';
  const p = new URLSearchParams(q);
  const h = new URLSearchParams(hash);
  const error = p.get('error_description') ?? h.get('error_description') ?? p.get('error') ?? h.get('error') ?? undefined;
  return {
    code: p.get('code') ?? undefined,
    reset: p.get('next') === 'reset' || p.get('type') === 'recovery' || h.get('type') === 'recovery',
    google: p.get('next') === 'google',
    error: error?.replace(/\+/g, ' '),
  };
}

/** How long Benched Parents can be in the background before fingerprint unlock asks again. */
export type LockAfter = '5m' | '1h' | 'restart';
export const LOCK_AFTER: { key: LockAfter; label: string; ms: number }[] = [
  { key: '5m', label: '5 minutes', ms: 5 * 60 * 1000 },
  { key: '1h', label: '1 hour', ms: 60 * 60 * 1000 },
  { key: 'restart', label: 'Only when Benched Parents restarts', ms: Infinity },
];
export const DEFAULT_LOCK_AFTER: LockAfter = '1h';
export const lockAfterMs = (k: string | null | undefined) => (LOCK_AFTER.find((o) => o.key === k) ?? LOCK_AFTER[1]).ms;

export const shouldRelock = (backgroundedAt: number | undefined, now = Date.now(), afterMs = lockAfterMs(DEFAULT_LOCK_AFTER)) =>
  backgroundedAt !== undefined && now - backgroundedAt >= afterMs;
