/**
 * Listas de canales en formato M3U (el estándar de VLC, Kodi…). Se leen desde una
 * dirección o un archivo y se guardan en IndexedDB. Se admiten emisiones http y https;
 * las http no se pueden reproducir dentro de una web https (contenido mixto) y se
 * ofrecen para abrir en VLC o en otra pestaña.
 */
import { useCallback, useEffect, useState } from 'react';
import { dbGet, dbSet } from './db';
import { hash } from './normalize';
import { checkUrl } from './url';

export interface Channel {
  id: string;
  name: string;
  logo?: string;
  groups: string[];
  url: string;
  quality?: string;
  notes: string[];
  /** Emisión http: el navegador no la reproduce dentro de una web https. */
  insecure?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  url?: string;
  addedAt: string;
  channels: Channel[];
  skipped: { http: number; invalid: number };
}

/** Protocolo de la página (las pruebas pueden simular https con __TELE90_PROTOCOL__). */
const pageProtocol = () => (globalThis as { __TELE90_PROTOCOL__?: string }).__TELE90_PROTOCOL__ ?? location.protocol;

/** Dirección de emisión válida: solo http o https, sin esquemas ejecutables. */
export function streamUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > 2048 || /[\u0000-\u001f\s]/.test(v)) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

const attr = (line: string, name: string) => line.match(new RegExp(`${name}="([^"]*)"`, 'i'))?.[1]?.trim();
const clean = (t: string) => t.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

export function parseM3U(text: string, max = 5000): { channels: Channel[]; skipped: { http: number; invalid: number } } {
  const channels: Channel[] = [];
  const skipped = { http: 0, invalid: 0 };
  const seen = new Set<string>();
  let info: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      info = line;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (!info) continue;
    const url = line;
    const meta = info;
    info = null;
    const check = streamUrl(url);
    if (!check) {
      skipped.invalid++;
      continue;
    }
    if (seen.has(check)) continue;
    seen.add(check);
    // Nombre: lo que va tras la última coma; calidad «(720p)» y notas «[Geo-blocked]» aparte.
    let name = clean(meta.slice(meta.lastIndexOf(',') + 1)).slice(0, 80);
    const quality = name.match(/\((\d{3,4}p)\)/)?.[1];
    const notes = [...name.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    name = name.replace(/\(\d{3,4}p\)/g, '').replace(/\[[^\]]+\]/g, '').trim() || 'Canal';
    const logoRaw = attr(meta, 'tvg-logo');
    const logo = logoRaw && checkUrl(logoRaw).ok ? logoRaw : undefined;
    const groups = (attr(meta, 'group-title') ?? '')
      .split(';')
      .map((g) => clean(g).slice(0, 40))
      .filter(Boolean);
    const insecure = check.startsWith('http://');
    if (insecure) skipped.http++;
    channels.push({ id: 'c-' + hash(check), name, logo, groups: groups.length ? groups : ['Undefined'], url: check, quality, notes, insecure });
    if (channels.length >= max) break;
  }
  return { channels, skipped };
}

/** Categorías habituales de iptv-org en español. */
export const GROUP_ES: Record<string, string> = {
  General: 'General',
  Entertainment: 'Entretenimiento',
  Movies: 'Cine',
  News: 'Noticias',
  Series: 'Series',
  Religious: 'Religión',
  Kids: 'Infantil',
  Education: 'Educación',
  Sports: 'Deportes',
  Music: 'Música',
  Documentary: 'Documentales',
  Shop: 'Compras',
  Undefined: 'Otros',
  Comedy: 'Comedia',
  Culture: 'Cultura',
  Business: 'Economía',
  Travel: 'Viajes',
  Cooking: 'Cocina',
  Animation: 'Animación',
  Classic: 'Clásicos',
  Family: 'Familia',
  Legislative: 'Institucional',
  Outdoor: 'Naturaleza',
  Weather: 'El tiempo',
  Science: 'Ciencia',
  Auto: 'Motor',
  Relax: 'Relax',
  Public: 'Pública',
  Lifestyle: 'Estilo de vida',
};
export const groupName = (g: string) => GROUP_ES[g] ?? g;

export async function fetchPlaylist(url: string): Promise<string> {
  const target = streamUrl(url);
  if (!target) throw new Error('La dirección no es válida (solo http o https).');
  if (target.startsWith('http://') && pageProtocol() === 'https:') {
    throw new Error('Esta web va por https y el navegador bloquea las listas http. Abre la dirección, guarda el archivo y súbelo con «Desde archivo».');
  }
  let res: Response;
  try {
    res = await fetch(target, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('No se pudo leer la lista desde el navegador (red o permisos CORS del servidor).');
  }
  if (!res.ok) throw new Error(`La lista respondió HTTP ${res.status}.`);
  const text = await res.text();
  if (text.length > 8_000_000) throw new Error('La lista supera 8 MB.');
  if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 5000))) throw new Error('Eso no parece una lista M3U.');
  return text;
}

export function useTv() {
  const [lists, setLists] = useState<Playlist[]>([]);
  const [favs, setFavs] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([dbGet<Playlist[]>('tv-lists'), dbGet<string[]>('tv-favs')]).then(([l, f]) => {
      setLists(l ?? []);
      setFavs(f ?? []);
      setReady(true);
    });
  }, []);
  const save = useCallback((next: Playlist[]) => {
    setLists(next);
    dbSet('tv-lists', next);
  }, []);
  const addList = useCallback(
    (name: string, text: string, url?: string): Playlist => {
      const { channels, skipped } = parseM3U(text);
      const id = 'l-' + hash(url ?? name + text.length);
      const pl: Playlist = { id, name: clean(name).slice(0, 60) || 'Mi lista', url, addedAt: new Date().toISOString(), channels, skipped };
      setLists((prev) => {
        const next = [...prev.filter((p) => p.id !== id), pl];
        dbSet('tv-lists', next);
        return next;
      });
      return pl;
    },
    [],
  );
  const removeList = useCallback((id: string) => save(lists.filter((l) => l.id !== id)), [lists, save]);
  const toggleFav = useCallback((id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      dbSet('tv-favs', next);
      return next;
    });
  }, []);
  return { lists, favs, ready, addList, removeList, toggleFav };
}

/** ¿Se puede reproducir dentro de la app? Las http solo si la propia app va por http. */
export const playableHere = (c: Channel) => !c.insecure || pageProtocol() === 'http:';

/** Enlaces para abrir una emisión fuera del navegador. */
export function externalOpeners(c: Channel) {
  const ua = navigator.userAgent;
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const u = new URL(c.url);
  const vlcAndroid = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};type=video/*;package=org.videolan.vlc;S.title=${encodeURIComponent(c.name)};end`;
  const vlcIos = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(c.url)}`;
  return { android, ios, vlc: android ? vlcAndroid : ios ? vlcIos : null };
}

/** Lista M3U de un solo canal, para abrirla con VLC en el ordenador. */
export function singleM3U(c: Channel) {
  return `#EXTM3U\n#EXTINF:-1,${c.name.replace(/[\r\n,]/g, ' ')}\n${c.url}\n`;
}
