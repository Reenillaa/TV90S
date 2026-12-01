/**
 * Canales de repuesto: para cada canal, otras emisiones (de cualquier lista o una
 * dirección pegada) que se prueban solas, en orden, si el canal no va.
 * Se guardan por perfil (y suben a la nube con todo lo demás).
 */
import { useCallback, useEffect, useState } from 'react';
import { dbGet, dbSet } from './db';
import { streamUrl, type Channel, type Playlist } from './iptv';
import { hash } from './normalize';
import { currentProfileId, profileKey } from './profiles';

export interface Spare {
  id: string;
  name: string;
  url: string;
  logo?: string;
  insecure?: boolean;
  listName?: string;
}
export type SpareMap = Record<string, Spare[]>;

const KEY = 'tv-repuestos';
const EVENT = 'tele90:repuestos';

export const spareFromChannel = (c: Channel, listName?: string): Spare => ({ id: c.id, name: c.name, url: c.url, logo: c.logo, insecure: c.insecure, listName });

/** Repuesto a partir de una dirección pegada. */
export function spareFromUrl(raw: string, name?: string): Spare | null {
  const url = streamUrl(raw);
  if (!url) return null;
  const guess = name?.trim() || new URL(url).hostname.replace(/^www\./, '');
  return { id: 'c-' + hash(url), name: guess.slice(0, 80), url, insecure: url.startsWith('http://') };
}

/** Nombre comparable: sin calidad (HD, FHD, 4K…), sin símbolos ni tildes. */
export const baseName = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(u?hd|fhd|sd|4k|uhd|hevc|h265|1080p?|720p?|backup|\d{3,4}p)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Mismo canal en otras listas (o con otra dirección en la misma): buenos repuestos. */
export function suggestions(c: Channel, lists: Playlist[], taken: Spare[], max = 6): { channel: Channel; list: Playlist }[] {
  const b = baseName(c.name);
  if (!b) return [];
  const used = new Set([c.url, ...taken.map((s) => s.url)]);
  const out: { channel: Channel; list: Playlist }[] = [];
  for (const l of lists)
    for (const x of l.channels) {
      if (used.has(x.url) || baseName(x.name) !== b) continue;
      used.add(x.url);
      out.push({ channel: x, list: l });
      if (out.length >= max) return out;
    }
  return out;
}

export function useSpares(pid?: string) {
  const id = pid ?? currentProfileId();
  const key = profileKey(id, KEY);
  const [map, setMap] = useState<SpareMap>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      dbGet<SpareMap>(key).then((m) => {
        if (!alive) return;
        setMap(m ?? {});
        setReady(true);
      });
    load();
    const on = (e: Event) => (e as CustomEvent<string>).detail === key && load();
    const onRestore = () => load();
    addEventListener(EVENT, on);
    addEventListener('tele90:tv-restored', onRestore);
    return () => {
      alive = false;
      removeEventListener(EVENT, on);
      removeEventListener('tele90:tv-restored', onRestore);
    };
  }, [key]);
  const save = useCallback(
    (fn: (prev: SpareMap) => SpareMap) =>
      setMap((prev) => {
        const next = fn(prev);
        dbSet(key, next).then(() => dispatchEvent(new CustomEvent(EVENT, { detail: key })));
        return next;
      }),
    [key],
  );
  const add = useCallback(
    (channelId: string, s: Spare) => save((prev) => ({ ...prev, [channelId]: [...(prev[channelId] ?? []).filter((x) => x.url !== s.url), s].slice(0, 12) })),
    [save],
  );
  const remove = useCallback(
    (channelId: string, spareId: string) =>
      save((prev) => {
        const list = (prev[channelId] ?? []).filter((x) => x.id !== spareId);
        const next = { ...prev };
        if (list.length) next[channelId] = list;
        else delete next[channelId];
        return next;
      }),
    [save],
  );
  const move = useCallback(
    (channelId: string, spareId: string, dir: -1 | 1) =>
      save((prev) => {
        const list = [...(prev[channelId] ?? [])];
        const i = list.findIndex((x) => x.id === spareId);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= list.length) return prev;
        [list[i], list[j]] = [list[j], list[i]];
        return { ...prev, [channelId]: list };
      }),
    [save],
  );
  return { map, ready, add, remove, move };
}
