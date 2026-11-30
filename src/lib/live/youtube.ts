/**
 * Resúmenes oficiales dentro de la app: búsqueda en el canal oficial de YouTube de cada
 * competición con la API de datos de YouTube (v3) y reproducción con el reproductor
 * oficial incrustado. Necesita una clave propia del usuario, que se guarda solo en
 * este navegador. Sin clave, la ficha ofrece el enlace a la búsqueda en el canal.
 */
import { useEffect, useState } from 'react';
import { compById } from '../../data/competitions';
import { dbGet, dbSet } from '../db';
import { plain } from '../normalize';
import type { Match } from '../types';

const KEY = 'tele90:yt-key';
const API = 'https://www.googleapis.com/youtube/v3';
const listeners = new Set<(k: string) => void>();

export function ytKey(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function setYtKey(k: string) {
  try {
    if (k) localStorage.setItem(KEY, k);
    else localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento */
  }
  listeners.forEach((l) => l(k));
}

export function useYtKey() {
  const [k, setK] = useState(ytKey);
  useEffect(() => {
    listeners.add(setK);
    return () => {
      listeners.delete(setK);
    };
  }, []);
  return k;
}

export interface Highlight {
  id: string;
  title: string;
  thumb: string;
  published: string;
  channel: string;
}

async function yt<T>(path: string, params: Record<string, string>, key: string): Promise<T> {
  const q = new URLSearchParams({ ...params, key });
  const res = await fetch(`${API}/${path}?${q}`, { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
  if (!res.ok) {
    let reason = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: { errors?: { reason?: string }[]; message?: string } };
      reason = body.error?.errors?.[0]?.reason ?? body.error?.message ?? reason;
    } catch {
      /* sin cuerpo */
    }
    throw new Error(reason);
  }
  return (await res.json()) as T;
}

/** Id del canal a partir de su @handle (se recuerda para siempre). */
async function channelId(handle: string, key: string): Promise<string | null> {
  const cached = await dbGet<string>(`yt-channel:${handle}`);
  if (cached) return cached;
  const d = await yt<{ items?: { id: string }[] }>('channels', { part: 'id', forHandle: `@${handle}` }, key);
  const id = d.items?.[0]?.id ?? null;
  if (id) await dbSet(`yt-channel:${handle}`, id);
  return id;
}

/** Comprueba la clave con una consulta barata (1 unidad de cuota). */
export async function testKey(key: string): Promise<string | null> {
  try {
    const d = await yt<{ items?: unknown[] }>('channels', { part: 'id', forHandle: '@NFL' }, key);
    return d.items?.length ? null : 'La clave responde, pero no encuentra el canal.';
  } catch (e) {
    const r = (e as Error).message;
    if (/keyInvalid|API key not valid|badRequest/i.test(r)) return 'La clave no es válida.';
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(r)) return 'Activa «YouTube Data API v3» en el proyecto de Google Cloud de esa clave.';
    if (/referer|forbidden|403/i.test(r)) return 'La clave no permite este sitio: revisa las restricciones de dominio.';
    if (/quota/i.test(r)) return 'Se ha agotado la cuota diaria de la clave.';
    return `No se pudo comprobar la clave (${r}).`;
  }
}

const nickOf = (name: string, nfl: boolean) => (nfl ? name.split(' ').pop()! : name);

/** Palabras del nombre que sirven para reconocer al equipo en el título del vídeo. */
function words(name: string) {
  return plain(name)
    .split(' ')
    .filter((w) => w.length > 3 && !['club', 'real', 'city', 'united', 'sport', 'athletic', 'calcio'].includes(w));
}

export function useHighlights(match: Match | undefined) {
  const key = useYtKey();
  const [state, setState] = useState<{ status: 'off' | 'nokey' | 'loading' | 'ok' | 'error'; videos: Highlight[]; error?: string }>({ status: 'off', videos: [] });
  const comp = compById(match?.comp);
  const handle = comp?.youtube;
  const eligible = !!match && match.status !== 'scheduled' && !!handle;

  useEffect(() => {
    if (!match || !eligible || !handle) {
      setState({ status: 'off', videos: [] });
      return;
    }
    if (!key) {
      setState({ status: 'nokey', videos: [] });
      return;
    }
    let alive = true;
    const cacheKey = `yt-hl:${match.id}`;
    (async () => {
      setState({ status: 'loading', videos: [] });
      const cached = await dbGet<{ at: number; videos: Highlight[] }>(cacheKey);
      // Los resúmenes se publican unas horas después: la caché vacía caduca antes.
      const ttl = cached?.videos.length ? 7 * 24 * 3600_000 : 2 * 3600_000;
      if (cached && Date.now() - cached.at < ttl) {
        if (alive) setState({ status: 'ok', videos: cached.videos });
        return;
      }
      try {
        const ch = await channelId(handle, key);
        if (!ch) throw new Error('No se encontró el canal oficial.');
        const nfl = match.sport === 'nfl';
        const start = Date.parse(match.start);
        const q = `${nickOf(match.home.name, nfl)} ${nickOf(match.away.name, nfl)} ${comp?.highlightsWord ?? 'highlights'}`;
        const d = await yt<{ items?: { id: { videoId: string }; snippet: { title: string; publishedAt: string; channelTitle: string; thumbnails: Record<string, { url: string }> } }[] }>(
          'search',
          {
            part: 'snippet',
            channelId: ch,
            q,
            type: 'video',
            videoEmbeddable: 'true',
            order: 'relevance',
            maxResults: '6',
            publishedAfter: new Date(start - 6 * 3600_000).toISOString(),
            publishedBefore: new Date(start + 6 * 24 * 3600_000).toISOString(),
          },
          key,
        );
        const hw = words(match.home.name);
        const aw = words(match.away.name);
        const videos = (d.items ?? [])
          .map((it) => ({
            id: it.id.videoId,
            title: it.snippet.title.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
            thumb: it.snippet.thumbnails.medium?.url ?? it.snippet.thumbnails.default?.url ?? '',
            published: it.snippet.publishedAt,
            channel: it.snippet.channelTitle,
          }))
          // Solo vídeos que nombran a alguno de los dos equipos.
          .filter((v) => {
            const t = plain(v.title);
            return hw.some((w) => t.includes(w)) || aw.some((w) => t.includes(w));
          })
          .filter((v) => /^[\w-]{6,20}$/.test(v.id) && v.thumb.startsWith('https://'))
          .slice(0, 4);
        await dbSet(cacheKey, { at: Date.now(), videos });
        if (alive) setState({ status: 'ok', videos });
      } catch (e) {
        if (alive) setState({ status: 'error', videos: [], error: (e as Error).message });
      }
    })();
    return () => {
      alive = false;
    };
  }, [match?.id, match?.status, eligible, handle, key, comp?.highlightsWord, match]);

  return { ...state, handle };
}
