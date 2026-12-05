import type { Kid, Team } from '../domain/types';

/**
 * Guess which kid a team belongs to from its name, using the teams already assigned to kids
 * (e.g. GameChanger "8U Blue Smith" ↔ TeamSnap "8U BLUE SMITH", or a shared birth year "2016").
 * Returns [] when there's no clear winner — better unassigned than wrong.
 */

const STOP = new Set([
  'team', 'the', 'and', 'of', 'fc', 'sc', 'club', 'travel', 'rec', 'league', 'fall', 'spring', 'summer', 'winter',
  'season', 'boys', 'girls', 'coed', 'practice', 'group', 'game', 'games', 'tournament', 'blue', 'red', 'white',
  'black', 'gold', 'green', 'orange', 'navy', 'gray', 'grey', 'purple', 'baseball', 'softball', 'soccer', 'hockey',
  'basketball', 'lacrosse', 'football', 'volleyball',
]);

interface Tok { t: string; w: number }

export function tokens(name: string): Tok[] {
  const out = new Map<string, number>();
  // Split glued letters+digits so "NH10U-2" reads as "nh 10u 2".
  const lower = name.toLowerCase().replace(/([a-tv-z])(\d)/g, '$1 $2');
  // Birth years (2010–2024) are the strongest signal for youth teams: "2016/17B", "2015/16B".
  for (const y of lower.match(/20(1\d|2[0-4])/g) ?? []) out.set(y, 3);
  // Age groups: "8u", "10u", "u10".
  for (const a of lower.match(/\b(\d{1,2}u|u\d{1,2})\b/g) ?? []) out.set(a.replace(/^u(\d+)$/, '$1u'), 2);
  for (const w of lower.split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w) || /^(\d{1,2}u|u\d{1,2})$/.test(w) || out.has(w)) continue;
    out.set(w, 1);
  }
  // Colours are weak alone but a full multi-word match still counts via the other words.
  return [...out].map(([t, w]) => ({ t, w }));
}

export function guessKids(name: string, kids: Kid[], teams: Team[], kidsForTeam: (teamId: string) => Kid[], excludeTeamId?: string): string[] {
  if (kids.length === 1) return [kids[0].id];
  const lower = name.toLowerCase();
  const named = kids.filter((k) => new RegExp(`\\b${k.name.toLowerCase().replace(/[^a-z0-9]/g, '')}\\b`).test(lower));
  if (named.length === 1) return [named[0].id];

  const mine = tokens(name);
  if (!mine.length) return [];
  const score = new Map<string, number>();
  for (const t of teams) {
    if (t.id === excludeTeamId) continue;
    const owners = kidsForTeam(t.id);
    if (owners.length !== 1) continue; // shared/unassigned teams tell us nothing
    const theirs = new Set(tokens(t.name).map((x) => x.t));
    const s = mine.filter((x) => theirs.has(x.t)).reduce((n, x) => n + x.w, 0);
    if (s > 0) score.set(owners[0].id, Math.max(score.get(owners[0].id) ?? 0, s));
  }
  const ranked = [...score].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < 2) return [];
  if (ranked[1] && ranked[1][1] === ranked[0][1]) return []; // tie → don't guess
  return [ranked[0][0]];
}
