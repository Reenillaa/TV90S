/**
 * Partidos de un mes entero para el calendario: una consulta por competición
 * (`scoreboard?dates=AAAAMM`). Se guarda en memoria y en IndexedDB unas horas.
 */
import { useEffect, useState } from 'react';
import { COMPETITIONS } from '../../data/competitions';
import { dbGet, dbSet } from '../db';
import type { Entry } from '../types';
import { API, eventToEntries, getJson, pool, type EspnScoreboard } from './espn';

const TTL = 3 * 3600_000;
const memory = new Map<string, { at: number; entries: Entry[] }>();

export async function loadMonth(ym: string, signal?: AbortSignal): Promise<Entry[]> {
  const q = ym.replace('-', '');
  const res = await pool(
    COMPETITIONS.map((c) => async () => {
      const sb = await getJson<EspnScoreboard>(`${API}/site/v2/sports/${c.path}/scoreboard?dates=${q}&limit=300`, signal);
      return (sb.events ?? []).flatMap((e) => eventToEntries(e, c));
    }),
    4,
  );
  const ok = res.filter((r): r is PromiseFulfilledResult<Entry[]> => r.status === 'fulfilled');
  if (!ok.length) throw new Error('Sin datos');
  return ok.flatMap((r) => r.value);
}

export function useMonth(ym: string, enabled: boolean) {
  const [state, setState] = useState<{ status: 'off' | 'loading' | 'ok' | 'error'; entries: Entry[] }>({ status: 'off', entries: [] });
  useEffect(() => {
    if (!enabled) {
      setState({ status: 'off', entries: [] });
      return;
    }
    let alive = true;
    const ctrl = new AbortController();
    const hit = memory.get(ym);
    if (hit) setState({ status: 'ok', entries: hit.entries });
    else setState({ status: 'loading', entries: [] });
    if (hit && Date.now() - hit.at < TTL) return;
    (async () => {
      const cached = await dbGet<{ at: number; entries: Entry[] }>(`month:${ym}`);
      if (alive && cached && !hit) {
        setState({ status: 'ok', entries: cached.entries });
        if (Date.now() - cached.at < TTL) {
          memory.set(ym, cached);
          return;
        }
      }
      try {
        const entries = await loadMonth(ym, ctrl.signal);
        if (!alive) return;
        const v = { at: Date.now(), entries };
        memory.set(ym, v);
        dbSet(`month:${ym}`, v);
        setState({ status: 'ok', entries });
      } catch {
        if (alive) setState((s) => (s.status === 'ok' ? s : { status: 'error', entries: [] }));
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [ym, enabled]);
  return state;
}
