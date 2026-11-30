import { useEffect, useState } from 'react';
import { KNOWN_TEAMS, WIKI_TITLES } from '../data/teams';
import { dbGet, dbSet } from './db';

/**
 * Escudos de los equipos conocidos sin archivo fijo: se localizan con UNA consulta
 * a la API pública de Wikipedia (action=query&prop=pageimages) desde el navegador
 * del usuario y se recuerdan 30 días en IndexedDB. No se incluyen en el build.
 */
const KEY = 'logos-wiki';
const TTL = 30 * 24 * 3600_000;

interface Cached {
  at: number;
  files: Record<string, string>;
}

let memory: Record<string, string> = {};
let pending: Promise<Record<string, string>> | null = null;
const listeners = new Set<(m: Record<string, string>) => void>();

async function resolve(): Promise<Record<string, string>> {
  const cached = await dbGet<Cached>(KEY);
  if (cached && Date.now() - cached.at < TTL) return cached.files;
  const missing = KNOWN_TEAMS.filter((t) => !t.logo && WIKI_TITLES[t.key]);
  if (missing.length === 0 || !navigator.onLine) return cached?.files ?? {};
  const params = new URLSearchParams({
    action: 'query',
    prop: 'pageimages',
    piprop: 'name',
    pilicense: 'any',
    redirects: '1',
    format: 'json',
    formatversion: '2',
    origin: '*',
    titles: missing.map((t) => WIKI_TITLES[t.key]).join('|'),
  });
  try {
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return cached?.files ?? {};
    const data = (await res.json()) as {
      query?: { pages?: { title: string; pageimage?: string }[]; normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] };
    };
    const q = data.query ?? {};
    const follow = (title: string) => {
      let t = title;
      for (const n of q.normalized ?? []) if (n.from === t) t = n.to;
      for (const r of q.redirects ?? []) if (r.from === t) t = r.to;
      return t;
    };
    const byTitle = new Map((q.pages ?? []).map((p) => [p.title, p.pageimage]));
    const files: Record<string, string> = {};
    for (const t of missing) {
      const file = byTitle.get(follow(WIKI_TITLES[t.key]));
      if (typeof file === 'string' && /\.(svg|png)$/i.test(file)) files[t.key] = file;
    }
    await dbSet(KEY, { at: Date.now(), files } satisfies Cached);
    return files;
  } catch {
    return cached?.files ?? {};
  }
}

export function useWikiLogos(enabled: boolean): Record<string, string> {
  const [map, setMap] = useState(memory);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setMap);
    if (!pending) {
      pending = resolve().then((m) => {
        memory = m;
        listeners.forEach((l) => l(m));
        return m;
      });
    } else pending.then(setMap);
    return () => {
      listeners.delete(setMap);
    };
  }, [enabled]);
  return map;
}
