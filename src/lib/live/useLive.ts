import { useCallback, useEffect, useRef, useState } from 'react';
import { COMPETITIONS } from '../../data/competitions';
import { dbGet, dbSet } from '../db';
import type { Entry } from '../types';
import { loadAll, type LiveBundle } from './espn';

export type LiveStatus = 'off' | 'loading' | 'ok' | 'error';

export interface LiveState {
  status: LiveStatus;
  entries: Entry[];
  logos: Record<string, string>;
  updatedAt?: string;
  /** Competiciones que no se pudieron cargar en la última actualización. */
  failed: string[];
  /** Mostrando la copia guardada mientras llega la actualización. */
  stale: boolean;
  nfl?: LiveBundle['nfl'];
}

const CACHE = 'live-cache';
const MODE = 'tele90:datos';
const MAX_CACHE_AGE = 12 * 3600_000;

export function liveEnabled(): boolean {
  try {
    return localStorage.getItem(MODE) !== 'demo';
  } catch {
    return true;
  }
}

export function setLiveEnabled(v: boolean) {
  try {
    localStorage.setItem(MODE, v ? 'live' : 'demo');
  } catch {
    /* sin almacenamiento */
  }
}

interface Cached {
  at: string;
  entries: Entry[];
  logos: Record<string, string>;
  nfl?: LiveBundle['nfl'];
}

export function useLive(enabled: boolean): LiveState & { refresh: () => void } {
  const [state, setState] = useState<LiveState>({ status: enabled ? 'loading' : 'off', entries: [], logos: {}, failed: [], stale: false });
  const liveComps = useRef<string[]>([]);
  const busy = useRef(false);

  const fetchNow = useCallback(async (only?: string[]) => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      const comps = only?.length ? COMPETITIONS.filter((c) => only.includes(c.id)) : COMPETITIONS;
      const bundle = await loadAll(comps);
      if (bundle.failed.length === comps.length) throw new Error('sin datos');
      liveComps.current = only?.length ? [...new Set([...liveComps.current.filter((c) => !only.includes(c)), ...bundle.liveComps])] : bundle.liveComps;
      setState((prev) => {
        // En una actualización parcial se sustituyen solo las competiciones recargadas.
        const keep = only?.length ? prev.entries.filter((e) => !comps.some((c) => c.id === e.comp)) : [];
        const entries = [...keep, ...bundle.entries];
        const next: LiveState = {
          status: 'ok',
          entries,
          logos: { ...prev.logos, ...bundle.logos },
          updatedAt: new Date().toISOString(),
          failed: bundle.failed,
          stale: false,
          nfl: bundle.nfl ?? prev.nfl,
        };
        dbSet(CACHE, { at: next.updatedAt ?? new Date().toISOString(), entries, logos: next.logos, nfl: next.nfl } satisfies Cached);
        return next;
      });
    } catch {
      setState((prev) => (prev.status === 'ok' ? { ...prev, stale: true } : { ...prev, status: 'error' }));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'off', entries: [], logos: {}, failed: [], stale: false });
      return;
    }
    let alive = true;
    setState((s) => ({ ...s, status: s.status === 'ok' ? 'ok' : 'loading' }));
    dbGet<Cached>(CACHE).then((c) => {
      if (!alive) return;
      if (c && Date.now() - Date.parse(c.at) < MAX_CACHE_AGE) {
        setState((s) => (s.status === 'ok' && !s.stale ? s : { status: 'ok', entries: c.entries, logos: c.logos, updatedAt: c.at, failed: [], stale: true, nfl: c.nfl }));
      }
      if (!navigator.onLine) {
        setState((s) => (s.status === 'loading' ? { ...s, status: 'error' } : s));
        return;
      }
      fetchNow();
    });

    // Refresco: cada minuto lo que esté en juego; cada 10 minutos todo.
    let tick = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      tick++;
      if (tick % 10 === 0) fetchNow();
      else if (liveComps.current.length) fetchNow(liveComps.current);
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchNow(liveComps.current.length ? liveComps.current : undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('online', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', onVisible);
    };
  }, [enabled, fetchNow]);

  return { ...state, refresh: () => fetchNow() };
}
