/**
 * The notification chat name that is this team, or undefined. TeamSnap's chat notifications carry
 * the team's exact name, so only an exact match (ignoring case and spacing) counts — a fuzzy match
 * like "8U BLUE SMITH" ≈ "8U Thanksgiving Saracena" would open the wrong team's chat.
 */
export function bestChatFor(teamName: string, chats: string[]): string | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const t = norm(teamName);
  if (!t) return undefined;
  return chats.find((c) => norm(c) === t);
}
