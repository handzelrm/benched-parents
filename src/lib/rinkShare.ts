import type { RinkCategory, RinkRating } from './rinks';
import { supabase } from './supabase';

/**
 * Rink ratings shared with every signed-in parent (Supabase table rink_ratings). Each parent's
 * stars are uploaded; notes stay on the phone. Everyone sees the average per category.
 */
export interface CommunityRating {
  /** How many parents rated this rink. */
  parents: number;
  /** Average stars per category. */
  scores: Partial<Record<RinkCategory, number>>;
  /** Average of the category averages. */
  overall?: number;
}

export interface SummaryRow { rink_key: string; category: string; average: number | string | null; raters: number | string }

/** Turns rink_rating_summary rows into one rating per rink. */
export function foldSummary(rows: SummaryRow[]): Record<string, CommunityRating> {
  const out: Record<string, CommunityRating> = {};
  for (const r of rows) {
    const c = (out[r.rink_key] ??= { parents: 0, scores: {} });
    if (r.category === '_parents') c.parents = Number(r.raters);
    else if (r.average !== null) c.scores[r.category as RinkCategory] = Number(r.average);
  }
  for (const c of Object.values(out)) {
    const vals = Object.values(c.scores).filter((v): v is number => typeof v === 'number');
    c.overall = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
  }
  return out;
}

export async function loadCommunityRatings(keys: string[]): Promise<Record<string, CommunityRating>> {
  if (!supabase || !keys.length) return {};
  const { data, error } = await supabase.rpc('rink_rating_summary', { keys });
  if (error) throw error;
  return foldSummary((data ?? []) as SummaryRow[]);
}

/** Uploads this parent's stars for one rink (or removes them when no stars are left). */
export async function uploadRating(key: string, r: RinkRating): Promise<void> {
  if (!supabase) return;
  const scores = Object.fromEntries(Object.entries(r.scores).filter(([, v]) => typeof v === 'number' && v >= 1 && v <= 5));
  if (!Object.keys(scores).length) {
    const { error } = await supabase.from('rink_ratings').delete().eq('rink_key', key);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('rink_ratings')
    .upsert({ rink_key: key, rink_name: r.name.slice(0, 120), scores, updated_at: r.updatedAt }, { onConflict: 'user_id,rink_key' });
  if (error) throw error;
}

/** "3.8 from 12 parents" */
export const communityLabel = (c: CommunityRating | undefined) =>
  !c?.parents || c.overall === undefined ? undefined : `${c.overall.toFixed(1)} from ${c.parents} parent${c.parents === 1 ? '' : 's'}`;
