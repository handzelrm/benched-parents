import { isAuthReturn, saveAuthLink } from '../lib/authReturn';
import { deliver, isOAuthReturn } from '../lib/oauthReturn';
import { importRouteFor, isIncomingFile } from '../lib/statsInbox';

/**
 * Runs before the router handles any incoming link. The TeamSnap sign-in return link isn't a
 * screen: hand it to the sign-in code and stay where we are (null = no navigation).
 * If the app was restarted while the browser was open, show the /oauth screen to finish up.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    // Email links and Google sign-in: keep the whole link (errors come after '#'), then open the screen.
    if (isAuthReturn(path)) saveAuthLink(path);
    if (isOAuthReturn(path)) {
      deliver(path);
      return initial ? '/oauth' : null;
    }
    // A stats export opened with Benched Parents (only CSV files are offered to it).
    if (isIncomingFile(path)) return importRouteFor(path) ?? null;
  } catch {
    // never crash on a bad link
  }
  return path;
}
