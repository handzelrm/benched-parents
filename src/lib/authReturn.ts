/**
 * The last sign-in link that opened the app (`sideline://auth-callback?...#...`), kept whole.
 * The router drops the part after `#`, which is where Supabase puts errors (for example when a
 * Google sign-up fails), so +native-intent saves the full link here for the auth-callback screen.
 */
let last: string | undefined;

export const isAuthReturn = (url: string) => /^sideline:\/\/+auth-callback\b|^\/?auth-callback\b/i.test(url);
export const saveAuthLink = (url: string) => { last = url; };
export const lastAuthLink = () => last;
