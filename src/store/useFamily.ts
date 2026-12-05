import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Account, Team } from '../domain/types';
import {
  applyShared, mergeForJoin, readShared, sharedFingerprint, toShared, type LocalFamily, type SharedFamily,
} from '../lib/familyShare';
import { supabase } from '../lib/supabase';

export interface FamilyMember { userId: string; username?: string }
export interface Family { id: string; code: string; members: FamilyMember[] }

const LOCAL_CARPOOL = 'sideline:carpool';
const PULL_MS = 5 * 60 * 1000;

const need = () => { if (!supabase) throw new Error('Accounts are not set up in this build.'); return supabase; };

/**
 * The family this parent shares with a co-parent: kids, which kids are on which team, hidden
 * teams, saved stats links and imported stats, plus carpool (who's driving). Changes here are
 * uploaded a moment later; the other parent's changes come down when Benched Parents opens, comes back
 * to the front, and every 5 minutes. Without a family, carpool is kept on this phone.
 */
export function useFamily(opts: {
  userId?: string; ready: boolean; local: LocalFamily; teams: Team[]; accounts: Account[];
  applyLocal: (next: LocalFamily) => void;
}) {
  const { userId, ready, local, teams, accounts, applyLocal } = opts;
  const [family, setFamily] = useState<Family | null | undefined>(undefined);
  const [error, setError] = useState<string>();
  const [carpool, setCarpool] = useState<Record<string, string>>({});
  const base = useRef<SharedFamily | undefined>(undefined);
  const lastFp = useRef<string | undefined>(undefined);
  const lastAt = useRef<string | undefined>(undefined);
  const live = useRef({ local, teams, accounts, applyLocal });
  useEffect(() => { live.current = { local, teams, accounts, applyLocal }; }, [local, teams, accounts, applyLocal]);

  const applyRemote = useCallback((data: unknown, at: string) => {
    const remote = readShared(data);
    base.current = remote;
    lastAt.current = at;
    const fp = sharedFingerprint(remote);
    if (fp === lastFp.current) return;
    lastFp.current = fp;
    const { local: l, teams: t, accounts: a } = live.current;
    live.current.applyLocal(applyShared(l, t, a, remote));
  }, []);

  const loadCarpool = useCallback(async (inFamily: boolean) => {
    if (!inFamily) {
      setCarpool(JSON.parse((await AsyncStorage.getItem(LOCAL_CARPOOL)) ?? '{}'));
      return;
    }
    const { data, error: e } = await need().from('carpool').select('event_key, driver');
    if (e) throw e;
    setCarpool(Object.fromEntries((data ?? []).map((r: { event_key: string; driver: string }) => [r.event_key, r.driver])));
  }, []);

  /** Pulls the family (and its members and carpool) from the server. */
  const pull = useCallback(async () => {
    if (!supabase || !userId) { setFamily(null); await loadCarpool(false).catch(() => {}); return; }
    try {
      const { data, error: e } = await supabase.from('families').select('id, invite_code, data, updated_at').maybeSingle();
      if (e) throw e;
      if (!data) {
        base.current = undefined; lastFp.current = undefined; lastAt.current = undefined;
        setFamily(null);
        await loadCarpool(false);
        setError(undefined);
        return;
      }
      const { data: rows } = await supabase.from('family_members').select('user_id, profiles(username)').eq('family_id', data.id);
      const members = (rows ?? []).map((r: { user_id: string; profiles: { username: string } | { username: string }[] | null }) => {
        const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
        return { userId: r.user_id, username: p?.username };
      });
      setFamily({ id: data.id, code: data.invite_code, members });
      if (data.updated_at !== lastAt.current) applyRemote(data.data, data.updated_at);
      await loadCarpool(true);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
    }
  }, [userId, applyRemote, loadCarpool]);

  useEffect(() => {
    if (!ready) return;
    // Syncs with the server (an external system); the state it sets arrives asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    pull();
    const t = setInterval(pull, PULL_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') pull(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [ready, pull]);

  // Upload this phone's changes (after checking for the other parent's newer ones first).
  const familyId = family?.id;
  useEffect(() => {
    if (!familyId || !supabase || !base.current) return;
    const sb = supabase;
    const timer = setTimeout(async () => {
      try {
        const { data: fresh } = await sb.from('families').select('data, updated_at').eq('id', familyId).maybeSingle();
        if (fresh && fresh.updated_at !== lastAt.current) {
          applyRemote(fresh.data, fresh.updated_at);
          return; // the merged result triggers this effect again
        }
        const { local: l, teams: t, accounts: a } = live.current;
        const doc = toShared(l, t, a, base.current);
        const fp = sharedFingerprint(doc);
        if (fp === lastFp.current) return;
        const { data: saved, error: e } = await sb.from('families').update({ data: doc }).eq('id', familyId).select('updated_at').single();
        if (e) throw e;
        base.current = doc; lastFp.current = fp; lastAt.current = saved.updated_at;
      } catch (e) {
        setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [familyId, local, teams, accounts, applyRemote]);

  const create = useCallback(async () => {
    const { local: l, teams: t, accounts: a } = live.current;
    const { error: e } = await need().rpc('create_family', { initial: toShared(l, t, a) });
    if (e) throw e;
    lastAt.current = undefined; lastFp.current = undefined;
    // Carry carpool notes kept on this phone into the family.
    const mine = JSON.parse((await AsyncStorage.getItem(LOCAL_CARPOOL)) ?? '{}') as Record<string, string>;
    const rows = Object.entries(mine).map(([event_key, driver]) => ({ event_key, driver }));
    if (rows.length) await need().from('carpool').upsert(rows, { onConflict: 'family_id,event_key' });
    await pull();
  }, [pull]);

  const join = useCallback(async (code: string) => {
    const sb = need();
    const { data: famId, error: e } = await sb.rpc('join_family', { code });
    if (e) throw e;
    const { data: row, error: e2 } = await sb.from('families').select('data').eq('id', famId).single();
    if (e2) throw e2;
    const { local: l, teams: t, accounts: a } = live.current;
    const merged = mergeForJoin(readShared(row.data), toShared(l, t, a));
    const { error: e3 } = await sb.from('families').update({ data: merged }).eq('id', famId);
    if (e3) throw e3;
    lastAt.current = undefined; lastFp.current = undefined;
    await pull();
  }, [pull]);

  const leave = useCallback(async () => {
    const { error: e } = await need().rpc('leave_family');
    if (e) throw e;
    await pull(); // kids and settings stay on this phone as they are
  }, [pull]);

  const newCode = useCallback(async () => {
    const { error: e } = await need().rpc('new_invite_code');
    if (e) throw e;
    await pull();
  }, [pull]);

  /** Sets (or clears, with undefined) who's driving to an event. */
  const setDriver = useCallback(async (eventKey: string, driver: string | undefined) => {
    const name = driver?.trim().slice(0, 40) || undefined;
    setCarpool((c) => { const n = { ...c }; if (name) n[eventKey] = name; else delete n[eventKey]; return n; });
    if (!familyId) {
      const cur = JSON.parse((await AsyncStorage.getItem(LOCAL_CARPOOL)) ?? '{}') as Record<string, string>;
      if (name) cur[eventKey] = name; else delete cur[eventKey];
      await AsyncStorage.setItem(LOCAL_CARPOOL, JSON.stringify(cur));
      return;
    }
    const sb = need();
    const { error: e } = name
      ? await sb.from('carpool').upsert({ event_key: eventKey, driver: name, updated_at: new Date().toISOString() }, { onConflict: 'family_id,event_key' })
      : await sb.from('carpool').delete().eq('event_key', eventKey);
    if (e) { await loadCarpool(true).catch(() => {}); throw e; }
  }, [familyId, loadCarpool]);

  return { family, familyError: error, pullFamily: pull, createFamily: create, joinFamily: join, leaveFamily: leave, newFamilyCode: newCode, carpool, setDriver };
}
