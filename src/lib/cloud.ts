/**
 * Nube propia de la sección TV (api/sync.php en el mismo servidor).
 *
 * - En cuanto hay alguna lista, se crea un código (t90-xxxx-xxxx-xxxx-xxxx) y todo se
 *   sube solo a cada cambio. El servidor recuerda el código en una cookie.
 * - Al abrir la app: si la nube es más nueva (otro móvil u ordenador), se baja; si el
 *   navegador había borrado los datos, el código vuelve por la cookie y se restaura todo.
 * - Con el código (o su enlace) se recupera todo en cualquier navegador.
 * Sin servidor PHP (GitHub Pages, desarrollo) la nube simplemente no aparece.
 */
import { useEffect, useState } from 'react';
import { dbGet, dbQuiet, dbSet } from './db';
import { hash } from './normalize';
import { DEFAULT_PROFILE, profileKey, type Profile } from './profiles';

const CODE = 'tele90:nube';
const AT = 'tele90:nube-at';
const DIRTY = 'tele90:nube-pendiente';
const PER_PROFILE = ['tv-lists', 'tv-favs', 'tv-secciones', 'tv-repuestos'] as const;
export const CODE_RE = /^t90-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/;

export interface CloudProfile {
  profile: Profile;
  data: Partial<Record<(typeof PER_PROFILE)[number], unknown>>;
  guideUrls: { name: string; url: string }[];
}
export interface CloudBlob {
  app: 'tele90';
  kind: 'nube-tv';
  version: 1;
  savedAt: string;
  current?: string;
  profiles: CloudProfile[];
}

export type CloudStatus = 'off' | 'checking' | 'idle' | 'saving' | 'saved' | 'restored' | 'error';
interface CloudState {
  available: boolean;
  status: CloudStatus;
  code: string | null;
  savedAt: string | null;
  error?: string;
}

/* ─────────────── Estado compartido ─────────────── */

let state: CloudState = { available: false, status: 'checking', code: null, savedAt: null };
const listeners = new Set<(s: CloudState) => void>();
const set = (patch: Partial<CloudState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
};
export function useCloud() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* sin almacenamiento */
    }
  },
};

/* ─────────────── Servidor ─────────────── */

const endpoint = (q: string) => new URL(`api/sync.php?${q}`, location.href.split('#')[0]).toString();

async function call<T>(q: string, init?: RequestInit): Promise<{ status: number; data: T | null }> {
  const res = await fetch(endpoint(q), { cache: 'no-store', credentials: 'same-origin', ...init });
  const type = res.headers.get('content-type') ?? '';
  if (!/json/i.test(type)) return { status: res.status === 200 ? 0 : res.status, data: null };
  return { status: res.status, data: (await res.json()) as T };
}

/** Código nuevo: 16 caracteres sin letras confusas (80 bits). */
export function newCode() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const s = [...bytes].map((b) => abc[b & 31]).join('');
  return `t90-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}

export const cloudLink = (code: string) => `${location.href.split('#')[0]}#/tv/nube/${code}`;

/* ─────────────── Recoger y aplicar ─────────────── */

async function collect(): Promise<CloudBlob> {
  const profiles = (await dbGet<Profile[]>('tv-profiles')) ?? [];
  const list = profiles.length ? profiles : [{ id: DEFAULT_PROFILE, name: 'Yo', color: '#ffb000', createdAt: new Date().toISOString() }];
  const out: CloudProfile[] = [];
  for (const p of list) {
    const data: CloudProfile['data'] = {};
    for (const k of PER_PROFILE) {
      const v = await dbGet(profileKey(p.id, k));
      if (v !== undefined) data[k] = v;
    }
    const guides = (await dbGet<{ name: string; url?: string }[]>(profileKey(p.id, 'tv-epg'))) ?? [];
    out.push({ profile: p, data, guideUrls: guides.filter((g): g is { name: string; url: string } => !!g.url).map((g) => ({ name: g.name, url: g.url })) });
  }
  return { app: 'tele90', kind: 'nube-tv', version: 1, savedAt: new Date().toISOString(), current: ls.get('tele90:perfil') ?? undefined, profiles: out };
}

const hasData = (b: CloudBlob) => b.profiles.some((p) => Array.isArray(p.data['tv-lists']) && (p.data['tv-lists'] as unknown[]).length > 0);

/**
 * Guarda la nube en este navegador. Con `merge`, junta lo de aquí con lo de la nube
 * (para no perder nada la primera vez que un aparato con listas se une a una nube).
 */
async function apply(blob: CloudBlob, merge: boolean) {
  dbQuiet(true);
  try {
    const local = merge ? await collect() : null;
    const profiles: Profile[] = [];
    const ids = new Set<string>();
    for (const cp of blob.profiles) {
      if (!cp?.profile?.id || ids.has(cp.profile.id)) continue;
      ids.add(cp.profile.id);
      profiles.push(cp.profile);
      const mine = local?.profiles.find((x) => x.profile.id === cp.profile.id);
      for (const k of PER_PROFILE) {
        let v = cp.data[k];
        if (mine && mine.data[k] !== undefined) {
          const a = mine.data[k];
          if (Array.isArray(v) && Array.isArray(a)) {
            // Listas por id; favoritos sin repetir
            const byId = new Map<string, unknown>();
            for (const x of [...a, ...v]) byId.set(typeof x === 'string' ? x : String((x as { id?: string }).id ?? JSON.stringify(x)), x);
            v = [...byId.values()];
          } else if (v && a && typeof v === 'object' && typeof a === 'object') v = { ...(a as object), ...(v as object) };
          else if (v === undefined) v = a;
        }
        await dbSet(profileKey(cp.profile.id, k), v ?? (k === 'tv-lists' || k === 'tv-favs' ? [] : {}));
      }
      // Guías: se dejan apuntadas y se descargan solas al abrir la tele
      const guides = (await dbGet<{ id: string; url?: string }[]>(profileKey(cp.profile.id, 'tv-epg'))) ?? [];
      const known = new Set(guides.map((g) => g.url));
      const stubs = cp.guideUrls
        .filter((g) => !known.has(g.url))
        .map((g) => ({ id: 'g-' + hash(g.url), name: g.name, url: g.url, updatedAt: '2000-01-01T00:00:00.000Z', channels: [], progs: {}, total: 0 }));
      if (stubs.length) await dbSet(profileKey(cp.profile.id, 'tv-epg'), [...guides, ...stubs]);
    }
    if (local) for (const lp of local.profiles) if (!ids.has(lp.profile.id) && hasData({ ...blob, profiles: [lp] })) {
      profiles.push(lp.profile);
      for (const k of PER_PROFILE) if (lp.data[k] !== undefined) await dbSet(profileKey(lp.profile.id, k), lp.data[k]);
    }
    if (profiles.length) await dbSet('tv-profiles', profiles);
    if (blob.current && profiles.some((p) => p.id === blob.current)) ls.set('tele90:perfil', blob.current);
  } finally {
    dbQuiet(false);
  }
  for (const p of blob.profiles) dispatchEvent(new CustomEvent('tele90:secciones', { detail: p.profile?.id }));
  dispatchEvent(new CustomEvent('tele90:tv-restored'));
}

/* ─────────────── Subir y bajar ─────────────── */

async function push(code: string, force = false) {
  const blob = await collect();
  // Nunca se sube una tele vacía encima de una nube con listas (el navegador pudo borrarlo todo)
  if (!hasData(blob) && !force) {
    ls.set(DIRTY, null);
    return;
  }
  set({ status: 'saving' });
  try {
    const body = JSON.stringify(blob);
    const r = await call<{ ok?: boolean; savedAt?: string; error?: string }>(`id=${code}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    if (r.status !== 200 || !r.data?.ok) throw new Error(r.data?.error ?? `HTTP ${r.status}`);
    ls.set(AT, blob.savedAt);
    ls.set(DIRTY, null);
    set({ status: 'saved', savedAt: blob.savedAt, error: undefined });
  } catch (e) {
    ls.set(DIRTY, '1');
    set({ status: 'error', error: (e as Error).message });
  }
}

async function pull(code: string, merge: boolean): Promise<boolean> {
  const r = await call<CloudBlob>(`id=${code}`);
  if (r.status === 404) return false;
  if (r.status !== 200 || !r.data || r.data.kind !== 'nube-tv') throw new Error('No se pudo leer la nube.');
  await apply(r.data, merge);
  ls.set(AT, r.data.savedAt);
  ls.set(DIRTY, null);
  set({ status: 'restored', savedAt: r.data.savedAt });
  return true;
}

/** Comprueba si la nube tiene algo más nuevo que este navegador y, si es así, lo baja. */
async function reconcile(code: string) {
  const meta = await call<{ savedAt?: string }>(`id=${code}&meta=1`);
  const localAt = ls.get(AT);
  const local = await collect();
  if (meta.status === 404) {
    if (hasData(local)) await push(code);
    return;
  }
  const cloudAt = meta.data?.savedAt ?? null;
  if (ls.get(DIRTY)) await push(code);
  else if (!localAt) await pull(code, hasData(local));
  else if (cloudAt && cloudAt > localAt) await pull(code, false);
  else set({ status: 'idle', savedAt: localAt });
}

/* ─────────────── Arranque y autoguardado ─────────────── */

let started = false;
let timer = 0;
/** Hasta comprobar la nube al arrancar, los cambios locales no cuentan (puede ser un perfil vacío recién creado). */
let settled = false;
let changedEarly = false;

export async function startCloud() {
  if (started) return;
  started = true;
  let ping: { status: number; data: { ok?: boolean; code?: string | null } | null };
  try {
    ping = await call('ping=1');
  } catch {
    ping = { status: 0, data: null };
  }
  if (ping.status !== 200 || !ping.data?.ok) {
    set({ available: false, status: 'off' });
    return;
  }
  let code = ls.get(CODE);
  if (!code && ping.data.code && CODE_RE.test(ping.data.code)) code = ping.data.code;
  if (code) ls.set(CODE, code);
  set({ available: true, status: 'idle', code: code ?? null, savedAt: ls.get(AT) });

  addEventListener('tele90:tv-changed', () => {
    if (!settled) {
      changedEarly = true;
      return;
    }
    ls.set(DIRTY, '1');
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      let c = state.code;
      if (!c) {
        // Primera lista: se crea la nube sola
        if (!hasData(await collect())) return;
        c = newCode();
        ls.set(CODE, c);
        set({ code: c });
      }
      await push(c);
    }, 1800);
  });
  // Al volver a la app, por si otro aparato ha cambiado algo
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.code && state.status !== 'saving') reconcile(state.code).catch(() => undefined);
  });

  try {
    if (code) await reconcile(code);
    else if (hasData(await collect())) {
      const c = newCode();
      ls.set(CODE, c);
      set({ code: c });
      await push(c);
    }
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  } finally {
    settled = true;
  }
  // Lo que se cambió mientras se comprobaba la nube (una lista añadida muy rápido, por ejemplo)
  if (changedEarly) dispatchEvent(new CustomEvent('tele90:tv-changed', { detail: 'arranque' }));
}

/** Usar un código (o enlace) en este navegador: baja la nube y la junta con lo de aquí. */
export async function joinCloud(input: string): Promise<string> {
  const code = (input.match(/t90-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}/i)?.[0] ?? '').toLowerCase();
  if (!CODE_RE.test(code)) throw new Error('Ese código no es válido. Tiene esta forma: t90-abcd-efgh-jkmn-pqrs');
  set({ status: 'saving' });
  const ok = await pull(code, true).catch((e) => {
    set({ status: 'error', error: (e as Error).message });
    throw e;
  });
  if (!ok) {
    set({ status: 'error', error: 'No hay nada guardado con ese código.' });
    throw new Error('No hay nada guardado con ese código.');
  }
  ls.set(CODE, code);
  set({ code });
  // Lo de este navegador que no estaba en la nube también se sube
  await push(code);
  set({ status: 'restored' });
  return code;
}

export async function saveNow() {
  if (!state.available) return;
  let c = state.code;
  if (!c) {
    c = newCode();
    ls.set(CODE, c);
    set({ code: c });
  }
  await push(c);
}
