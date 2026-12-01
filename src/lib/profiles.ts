/**
 * Perfiles de la sección TV: cada uno con sus listas, favoritos y guías. Todo vive en
 * este navegador (IndexedDB); se pide almacenamiento persistente para que el navegador
 * no lo borre por falta de espacio, y se puede exportar e importar como copia de seguridad.
 */
import { useCallback, useEffect, useState } from 'react';
import { dbGet, dbSet } from './db';

export interface Profile {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

/** El perfil inicial usa las claves de siempre, así nadie pierde lo que ya tenía. */
export const DEFAULT_PROFILE = 'p-default';
const CURRENT = 'tele90:perfil';
export const PROFILE_COLORS = ['#ffb000', '#ff5a4e', '#3fb6ff', '#5ee08a', '#c77dff', '#ff8fc7'];

/** Clave de almacenamiento de un dato para un perfil. */
export const profileKey = (pid: string, base: string) => (pid === DEFAULT_PROFILE ? base : `${base}:${pid}`);

/** Perfil de TV activo (también lo usan las fichas de partido para su canal de inicio). */
export const currentProfileId = () => readCurrent();

const readCurrent = () => {
  try {
    return localStorage.getItem(CURRENT) ?? DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
};

export type Persistence = 'si' | 'no' | 'desconocido';

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [current, setCurrent] = useState<string>(readCurrent);
  const [ready, setReady] = useState(false);
  const [persisted, setPersisted] = useState<Persistence>('desconocido');

  const [tick, setTick] = useState(0);
  // Al restaurar desde la nube se vuelven a leer
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    addEventListener('tele90:tv-restored', on);
    return () => removeEventListener('tele90:tv-restored', on);
  }, []);
  useEffect(() => {
    setCurrent(readCurrent());
    dbGet<Profile[]>('tv-profiles').then((p) => {
      const list = p?.length ? p : [{ id: DEFAULT_PROFILE, name: 'Yo', color: PROFILE_COLORS[0], createdAt: new Date().toISOString() }];
      setProfiles(list);
      if (!p?.length) dbSet('tv-profiles', list);
      if (!list.some((x) => x.id === readCurrent())) setCurrent(list[0].id);
      setReady(true);
    });
    // Pide al navegador que no borre los datos de esta web aunque le falte espacio
    const st = navigator.storage;
    if (st?.persist) {
      st.persisted()
        .then((already) => (already ? true : st.persist()))
        .then((ok) => setPersisted(ok ? 'si' : 'no'))
        .catch(() => setPersisted('desconocido'));
    }
  }, [tick]);

  const save = (next: Profile[]) => {
    setProfiles(next);
    dbSet('tv-profiles', next);
  };

  const select = useCallback((id: string) => {
    setCurrent(id);
    try {
      localStorage.setItem(CURRENT, id);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  const create = useCallback(
    (name: string) => {
      const p: Profile = { id: 'p-' + Date.now().toString(36), name: name.trim().slice(0, 24) || 'Perfil', color: PROFILE_COLORS[profiles.length % PROFILE_COLORS.length], createdAt: new Date().toISOString() };
      save([...profiles, p]);
      select(p.id);
      return p;
    },
    [profiles, select],
  );

  const rename = useCallback((id: string, name: string) => save(profiles.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 24) || p.name } : p))), [profiles]);

  const remove = useCallback(
    async (id: string) => {
      const next = profiles.filter((p) => p.id !== id);
      if (!next.length) return;
      save(next);
      for (const base of ['tv-lists', 'tv-favs', 'tv-epg', 'tv-secciones', 'tv-repuestos']) await dbSet(profileKey(id, base), undefined);
      if (current === id) select(next[0].id);
    },
    [profiles, current, select],
  );

  const profile = profiles.find((p) => p.id === current) ?? profiles[0];
  return { profiles, profile, current: profile?.id ?? current, ready, persisted, select, create, rename, remove, tick };
}

/** Copia de seguridad de un perfil (las guías se guardan como direcciones y se vuelven a descargar). */
export interface Backup {
  app: 'tele90';
  kind: 'perfil-tv';
  version: 1;
  exportedAt: string;
  profile: { name: string; color: string };
  lists: unknown[];
  favs: string[];
  guideUrls: { name: string; url: string }[];
  /** Canal de inicio por apartado (NFL, fútbol, LaLiga…). */
  sections?: Record<string, unknown>;
  /** Canales de repuesto de cada canal. */
  spares?: Record<string, unknown>;
}

export async function exportProfile(pid: string, profile: Profile): Promise<Backup> {
  const [lists, favs, guides, sections, spares] = await Promise.all([
    dbGet<unknown[]>(profileKey(pid, 'tv-lists')),
    dbGet<string[]>(profileKey(pid, 'tv-favs')),
    dbGet<{ name: string; url?: string }[]>(profileKey(pid, 'tv-epg')),
    dbGet<Record<string, unknown>>(profileKey(pid, 'tv-secciones')),
    dbGet<Record<string, unknown>>(profileKey(pid, 'tv-repuestos')),
  ]);
  return {
    app: 'tele90',
    kind: 'perfil-tv',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: { name: profile.name, color: profile.color },
    lists: lists ?? [],
    favs: favs ?? [],
    guideUrls: (guides ?? []).filter((g): g is { name: string; url: string } => !!g.url).map((g) => ({ name: g.name, url: g.url })),
    sections: sections ?? {},
    spares: spares ?? {},
  };
}

export function readBackup(text: string): Backup {
  let data: Partial<Backup>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es una copia de seguridad de Tele90.');
  }
  if (data?.app !== 'tele90' || data.kind !== 'perfil-tv' || !Array.isArray(data.lists)) throw new Error('El archivo no es una copia de seguridad de Tele90.');
  return {
    app: 'tele90',
    kind: 'perfil-tv',
    version: 1,
    exportedAt: String(data.exportedAt ?? ''),
    profile: { name: String(data.profile?.name ?? 'Perfil').slice(0, 24), color: /^#[0-9a-f]{6}$/i.test(String(data.profile?.color)) ? String(data.profile!.color) : PROFILE_COLORS[1] },
    lists: data.lists,
    favs: Array.isArray(data.favs) ? data.favs.filter((f) => typeof f === 'string') : [],
    guideUrls: Array.isArray(data.guideUrls) ? data.guideUrls.filter((g) => typeof g?.url === 'string' && /^https?:\/\//.test(g.url)).map((g) => ({ name: String(g.name ?? 'Guía').slice(0, 60), url: g.url })) : [],
    sections: cleanSections(data.sections),
    spares: cleanSpares(data.spares),
  };
}

export async function writeBackup(pid: string, b: Backup) {
  await dbSet(profileKey(pid, 'tv-lists'), b.lists);
  await dbSet(profileKey(pid, 'tv-favs'), b.favs);
  await dbSet(profileKey(pid, 'tv-secciones'), b.sections ?? {});
  await dbSet(profileKey(pid, 'tv-repuestos'), b.spares ?? {});
}

function cleanSpares(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[\w-]{1,40}$/.test(k) || !Array.isArray(v)) continue;
    const list = v
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof x.url === 'string' && /^https?:\/\//.test(x.url as string))
      .slice(0, 12)
      .map((x) => ({ id: String(x.id ?? x.url).slice(0, 40), name: String(x.name ?? 'Repuesto').slice(0, 80), url: (x.url as string).slice(0, 2048), insecure: (x.url as string).startsWith('http://'), listName: typeof x.listName === 'string' ? x.listName.slice(0, 60) : undefined }));
    if (list.length) out[k] = list;
  }
  return out;
}

/** Solo se aceptan canales con dirección http(s) y textos cortos. */
function cleanSections(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, Record<string, unknown>>)) {
    if (!/^[\w.-]{1,40}$/.test(k) || !v || typeof v.url !== 'string' || !/^https?:\/\//.test(v.url) || typeof v.channelId !== 'string') continue;
    out[k] = {
      channelId: v.channelId.slice(0, 40),
      name: String(v.name ?? 'Canal').slice(0, 80),
      url: v.url.slice(0, 2048),
      logo: typeof v.logo === 'string' && /^https:\/\//.test(v.logo) ? v.logo : undefined,
      insecure: v.url.startsWith('http://'),
      tvgId: typeof v.tvgId === 'string' ? v.tvgId.slice(0, 80) : undefined,
      listName: typeof v.listName === 'string' ? v.listName.slice(0, 60) : undefined,
      pickedAt: String(v.pickedAt ?? new Date().toISOString()),
    };
  }
  return out;
}
