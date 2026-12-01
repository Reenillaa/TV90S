import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { demoEntries } from '../data/demo';
import { liveEnabled, setLiveEnabled, useLive, type LiveState } from './live/useLive';
import { addEntries, buildCatalog, exportCatalog, parseCatalog } from './catalog';
import { dbGet, dbSet } from './db';
import type { Correction, Doubt, Entry, Match, PendingSource, PlaybackState } from './types';
import { domainOf, isRelative } from './url';

interface Snapshot {
  savedAt: string;
  matches: Match[];
}

export interface ImportReport {
  added: number;
  updated: number;
  unchanged: number;
  pending: number;
  errors: string[];
  matchesBefore: number;
  matchesAfter: number;
}

export interface DataInfo {
  mode: 'live' | 'demo';
  status: LiveState['status'];
  updatedAt?: string;
  stale: boolean;
  failed: string[];
  logos: Record<string, string>;
  nfl?: LiveState['nfl'];
}

interface StoreValue {
  ready: boolean;
  data: DataInfo;
  setLiveMode: (on: boolean) => void;
  refreshLive: () => void;
  favTeams: string[];
  toggleFavTeam: (key: string) => void;
  online: boolean;
  offlineSnapshot: Snapshot | null;
  matches: Match[];
  doubts: Doubt[];
  entries: Entry[];
  allEntries: Entry[];
  favorites: string[];
  pending: PendingSource[];
  corrections: Correction[];
  playback: Record<string, PlaybackState>;
  setPlayback: (sourceId: string, state: PlaybackState) => void;
  toggleFavorite: (id: string) => void;
  importText: (text: string, origin: string) => ImportReport;
  importFeed: (url: string) => Promise<ImportReport>;
  addManual: (entries: Entry[]) => ImportReport;
  approvePending: (id: string) => void;
  rejectPending: (id: string) => void;
  correct: (c: Correction) => void;
  exportJson: () => string;
  removeEntries: (keys: string[]) => void;
  /** Partidos extra del calendario (un mes entero): se suman a los de tiempo real sin guardarse. */
  setCalendarEntries: (entries: Entry[]) => void;
}

const Ctx = createContext<StoreValue | null>(null);

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider ausente');
  return v;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [pending, setPending] = useState<PendingSource[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [playback, setPlaybackMap] = useState<Record<string, PlaybackState>>({});
  const demo = useMemo(() => demoEntries(), []);
  const [liveOn, setLiveOn] = useState(liveEnabled);
  const live = useLive(liveOn);
  const [favTeams, setFavTeams] = useState<string[]>([]);
  const [idbReady, setIdbReady] = useState(false);
  const [calendar, setCalendar] = useState<Entry[]>([]);
  // Partidos base: tiempo real si hay datos; la demo si no (o si se elige la demo).
  const base = useMemo(() => {
    if (live.status !== 'ok') return live.status === 'loading' ? [] : demo;
    const known = new Set(live.entries.map((e) => e.originId));
    return [...live.entries, ...calendar.filter((e) => !known.has(e.originId))];
  }, [live.status, live.entries, demo, calendar]);
  const baseRef = useRef(base);
  baseRef.current = base;
  const snapshotSaved = useRef(false);

  // Referencias para que las importaciones encadenadas lean siempre el último estado.
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const correctionsRef = useRef(corrections);
  correctionsRef.current = corrections;

  useEffect(() => {
    let alive = true;
    Promise.all([
      dbGet<Entry[]>('entries'),
      dbGet<string[]>('favorites'),
      dbGet<Correction[]>('corrections'),
      dbGet<PendingSource[]>('pending'),
      dbGet<Snapshot>('snapshot'),
      dbGet<string[]>('favTeams'),
    ]).then(([e, f, c, p, s, ft]) => {
      if (!alive) return;
      setEntries(e ?? []);
      setFavorites(f ?? []);
      setCorrections(c ?? []);
      setPending(p ?? []);
      setSnapshot(s ?? null);
      setFavTeams(ft ?? []);
      setIdbReady(true);
    });
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    addEventListener('online', on);
    addEventListener('offline', off);
    return () => {
      alive = false;
      removeEventListener('online', on);
      removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    setReady(idbReady && live.status !== 'loading');
  }, [idbReady, live.status]);

  const built = useMemo(() => buildCatalog([...base, ...entries], corrections), [base, entries, corrections]);

  // Agenda guardada para usarla sin conexión.
  useEffect(() => {
    if (!ready || !online) return;
    const save = () => {
      const snap = { savedAt: new Date().toISOString(), matches: built.matches };
      dbSet('snapshot', snap);
      setSnapshot(snap);
    };
    // La primera copia se guarda al momento; las siguientes, agrupadas.
    if (!snapshotSaved.current) {
      snapshotSaved.current = true;
      save();
      return;
    }
    const t = setTimeout(save, 400);
    return () => clearTimeout(t);
  }, [built, ready, online]);

  const persist = useCallback((key: string, value: unknown) => {
    dbSet(key, value);
  }, []);

  const commitEntries = useCallback(
    (incoming: Entry[], errors: string[], pendingCount = 0): ImportReport => {
      const before = buildCatalog([...baseRef.current, ...entriesRef.current], correctionsRef.current).matches.length;
      const res = addEntries(entriesRef.current, incoming);
      entriesRef.current = res.entries;
      setEntries(res.entries);
      persist('entries', res.entries);
      const after = buildCatalog([...baseRef.current, ...res.entries], correctionsRef.current).matches.length;
      return { added: res.added, updated: res.updated, unchanged: res.unchanged, pending: pendingCount, errors, matchesBefore: before, matchesAfter: after };
    },
    [persist],
  );

  const importText = useCallback(
    (text: string, origin: string) => {
      const parsed = parseCatalog(text, origin, { allowRelative: true });
      if (parsed.favorites.length) {
        setFavorites((prev) => {
          const next = [...new Set([...prev, ...parsed.favorites])];
          persist('favorites', next);
          return next;
        });
      }
      if (parsed.corrections.length) {
        const known = new Set(correctionsRef.current.map((c) => `${c.type}|${c.a}|${c.b}`));
        const fresh = parsed.corrections.filter((c) => !known.has(`${c.type}|${c.a}|${c.b}`));
        if (fresh.length) {
          const next = [...correctionsRef.current, ...fresh];
          correctionsRef.current = next;
          setCorrections(next);
          persist('corrections', next);
        }
      }
      return commitEntries(parsed.entries, parsed.errors);
    },
    [commitEntries, persist],
  );

  const importFeed = useCallback(
    async (url: string): Promise<ImportReport> => {
      const empty = { added: 0, updated: 0, unchanged: 0, pending: 0, matchesBefore: 0, matchesAfter: 0 };
      let res: Response;
      try {
        res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      } catch {
        return { ...empty, errors: ['No se pudo leer el feed desde el navegador (red o CORS). Puedes añadir los partidos a mano.'] };
      }
      if (!res.ok) return { ...empty, errors: [`El feed respondió HTTP ${res.status}. Puedes añadir los partidos a mano.`] };
      const type = res.headers.get('content-type') ?? '';
      if (!/json/i.test(type)) return { ...empty, errors: ['El feed no devuelve JSON. Solo se admiten feeds con el esquema documentado.'] };
      const text = await res.text();
      const feedDomain = domainOf(url);
      const sameOriginFeed = new URL(url, location.href).origin === location.origin;
      const parsed = parseCatalog(text, url, { allowRelative: sameOriginFeed });
      const accepted: Entry[] = [];
      const proposals: PendingSource[] = [];
      const now = new Date().toISOString();
      for (const e of parsed.entries) {
        const srcDomain = e.source ? (isRelative(e.source.url) ? feedDomain : domainOf(e.source.url)) : feedDomain;
        if (!e.source || srcDomain === feedDomain) accepted.push(e);
        else {
          accepted.push({ ...e, source: undefined, key: e.key.replace(/\|[^|]*$/, '|-') });
          proposals.push({ id: e.key, entry: e, feedUrl: url, domain: srcDomain, receivedAt: now });
        }
      }
      const known = new Set([...pending.map((p) => p.id), ...entriesRef.current.map((e) => e.key)]);
      const fresh = proposals.filter((p) => !known.has(p.id));
      if (fresh.length) {
        setPending((prev) => {
          const next = [...prev, ...fresh];
          persist('pending', next);
          return next;
        });
      }
      return commitEntries(accepted, parsed.errors, fresh.length);
    },
    [commitEntries, pending, persist],
  );

  const approvePending = useCallback(
    (id: string) => {
      const p = pending.find((x) => x.id === id);
      if (!p) return;
      commitEntries([p.entry], []);
      const next = pending.filter((x) => x.id !== id);
      setPending(next);
      persist('pending', next);
    },
    [commitEntries, pending, persist],
  );

  const rejectPending = useCallback(
    (id: string) => {
      const next = pending.filter((x) => x.id !== id);
      setPending(next);
      persist('pending', next);
    },
    [pending, persist],
  );

  const correct = useCallback(
    (c: Correction) => {
      const next = [...correctionsRef.current.filter((x) => !((x.a === c.a && x.b === c.b) || (x.a === c.b && x.b === c.a))), c];
      correctionsRef.current = next;
      setCorrections(next);
      persist('corrections', next);
    },
    [persist],
  );

  const toggleFavorite = useCallback(
    (id: string) => {
      setFavorites((prev) => {
        const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
        persist('favorites', next);
        return next;
      });
    },
    [persist],
  );

  const toggleFavTeam = useCallback(
    (key: string) => {
      setFavTeams((prev) => {
        const next = prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev];
        persist('favTeams', next);
        return next;
      });
    },
    [persist],
  );

  const setLiveMode = useCallback((on: boolean) => {
    setLiveEnabled(on);
    setLiveOn(on);
  }, []);

  const removeEntries = useCallback(
    (keys: string[]) => {
      const drop = new Set(keys);
      const next = entriesRef.current.filter((e) => !drop.has(e.key));
      entriesRef.current = next;
      setEntries(next);
      persist('entries', next);
    },
    [persist],
  );

  const setPlayback = useCallback((sourceId: string, state: PlaybackState) => {
    setPlaybackMap((prev) => (prev[sourceId]?.kind === state.kind && JSON.stringify(prev[sourceId]) === JSON.stringify(state) ? prev : { ...prev, [sourceId]: state }));
  }, []);

  const exportJson = useCallback(() => JSON.stringify(exportCatalog(entriesRef.current, favorites, correctionsRef.current), null, 2), [favorites]);

  const offlineSnapshot = !online && snapshot ? snapshot : null;
  const value: StoreValue = {
    ready,
    data: { mode: liveOn ? 'live' : 'demo', status: live.status, updatedAt: live.updatedAt, stale: live.stale, failed: live.failed, logos: live.logos, nfl: live.nfl },
    setLiveMode,
    refreshLive: live.refresh,
    favTeams,
    toggleFavTeam,
    online,
    offlineSnapshot,
    matches: offlineSnapshot ? offlineSnapshot.matches : built.matches,
    doubts: built.doubts,
    entries,
    allEntries: [...base, ...entries],
    favorites,
    pending,
    corrections,
    playback,
    setPlayback,
    toggleFavorite,
    importText,
    importFeed,
    addManual: (list) => commitEntries(list, []),
    approvePending,
    rejectPending,
    correct,
    exportJson,
    removeEntries,
    setCalendarEntries: setCalendar,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
