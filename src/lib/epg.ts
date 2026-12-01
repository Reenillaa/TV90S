/**
 * Guías de programación (EPG) en formato XMLTV, el estándar que usan Kodi, TiviMate…
 * Pueden pesar decenas de MB, así que se leen a trozos (también comprimidas en .gz) y
 * solo se guarda la ventana que interesa: desde hace un rato hasta pasado mañana.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { dbGet, dbSet } from './db';
import { hash } from './normalize';
import { streamUrl } from './iptv';
import { profileKey } from './profiles';

export interface Prog {
  /** Inicio y fin en milisegundos. */
  s: number;
  e: number;
  t: string;
  d?: string;
  c?: string;
  /** Subtítulo (género, año, edad…). */
  st?: string;
  /** Póster o imagen del programa. */
  i?: string;
}

export interface GuideChannel {
  id: string;
  names: string[];
  icon?: string;
}

export interface Guide {
  id: string;
  name: string;
  url?: string;
  updatedAt: string;
  channels: GuideChannel[];
  progs: Record<string, Prog[]>;
  total: number;
}

const BACK = 2 * 3600_000;
const AHEAD = 36 * 3600_000;
const MAX_PROGS = 80_000;

/** Protocolo de la página (las pruebas pueden simular https con __TELE90_PROTOCOL__). */
const pageProtocol = () => (globalThis as { __TELE90_PROTOCOL__?: string }).__TELE90_PROTOCOL__ ?? location.protocol;

/** Abre una dirección o un archivo como texto por trozos, descomprimiendo gzip si hace falta. */
export async function openText(src: string | File): Promise<AsyncGenerator<string>> {
  let body: ReadableStream<Uint8Array>;
  if (typeof src === 'string') {
    const target = streamUrl(src);
    if (!target) throw new Error('La dirección no es válida (solo http o https).');
    if (target.startsWith('http://') && pageProtocol() === 'https:') {
      throw new Error('Esta web va por https y el navegador bloquea las direcciones http. Abre la dirección, guarda el archivo y súbelo con «Desde archivo».');
    }
    let res: Response;
    try {
      res = await fetch(target, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    } catch {
      throw Object.assign(new Error('El servidor no deja que una web lea esa dirección (permisos CORS) o no responde.'), { blocked: target });
    }
    if (!res.ok || !res.body) throw new Error(`La dirección respondió HTTP ${res.status}.`);
    body = res.body;
  } else {
    body = src.stream();
  }
  const reader = body.getReader();
  const first = await reader.read();
  const head = first.value ?? new Uint8Array();
  const rest = new ReadableStream<Uint8Array>({
    start(c) {
      if (head.length) c.enqueue(head);
    },
    async pull(c) {
      const { done, value } = await reader.read();
      if (done) c.close();
      else c.enqueue(value);
    },
    cancel(r) {
      return reader.cancel(r);
    },
  });
  const gz = head[0] === 0x1f && head[1] === 0x8b;
  if (gz && typeof DecompressionStream === 'undefined') throw new Error('Este navegador no sabe descomprimir .gz; usa la versión .xml.');
  const plain = gz ? rest.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>) : rest;
  const text = plain.pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>);
  return (async function* () {
    const r = text.getReader();
    try {
      for (;;) {
        const { done, value } = await r.read();
        if (done) return;
        yield value;
      }
    } finally {
      r.releaseLock();
    }
  })();
}

export const looksXmltv = (start: string) => /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<tv[\s>]/i.test(start.replace(/^﻿/, ''));

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return ENT[e] ?? m;
    })
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** Quita las etiquetas de formato de Kodi: [COLOR x]…[/COLOR], [B], [I], [CR]… */
export const unkodi = (s: string) =>
  s
    .replace(/\[CR\]/gi, ' ')
    .replace(/\[\/?(?:COLOR|B|I|UPPERCASE|LOWERCASE|CAPITALIZE|LIGHT|TABS)(?:\s[^\]]*)?\]/gi, '');
const one = (s: string) => unkodi(unxml(s)).replace(/\s+/g, ' ').trim();

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? unxml(m[2] ?? m[3] ?? '') : undefined;
};
const inner = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1] : undefined;
};

/** «20261201074900 +0100» → milisegundos. */
export function xmltvTime(v: string | undefined): number | null {
  const m = v?.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*(?:([+-])(\d{2}):?(\d{2}))?/);
  if (!m) return null;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  const off = m[7] ? (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60_000 : 0;
  return utc - off;
}

export interface ParseProgress {
  bytes: number;
  progs: number;
}

/** Lee una guía XMLTV por trozos y se queda con la ventana útil. */
export async function parseXmltv(chunks: AsyncIterable<string>, now = Date.now(), onProgress?: (p: ParseProgress) => void) {
  const channels = new Map<string, GuideChannel>();
  const progs: Record<string, Prog[]> = {};
  let total = 0;
  let kept = 0;
  let bytes = 0;
  let buf = '';
  let seenTv = false;
  const from = now - BACK;
  const to = now + AHEAD;
  const take = (el: string, kind: 'channel' | 'programme') => {
    const open = el.slice(0, el.indexOf('>') + 1);
    if (kind === 'channel') {
      const id = attr(open, 'id');
      if (!id) return;
      const names = [...el.matchAll(/<display-name(?:\s[^>]*)?>([\s\S]*?)<\/display-name>/gi)].map((m) => one(m[1])).filter(Boolean);
      const iconTag = el.match(/<icon\s[^>]*>/i)?.[0];
      const icon = iconTag ? attr(iconTag, 'src') : undefined;
      channels.set(id, { id, names: [...new Set(names)].slice(0, 12), icon: icon && /^https?:\/\//i.test(icon) ? icon : undefined });
      return;
    }
    total++;
    const s = xmltvTime(attr(open, 'start'));
    const e = xmltvTime(attr(open, 'stop')) ?? (s !== null ? s + 3600_000 : null);
    const ch = attr(open, 'channel');
    if (s === null || e === null || !ch || e < from || s > to || kept >= MAX_PROGS) return;
    const t = one(inner(el, 'title') ?? '').slice(0, 140);
    if (!t) return;
    const dRaw = inner(el, 'desc');
    const d = dRaw ? one(dRaw).slice(0, 260) : undefined;
    const cRaw = inner(el, 'category');
    const c = cRaw ? one(cRaw).slice(0, 40) : undefined;
    const stRaw = inner(el, 'sub-title');
    const st = stRaw ? one(stRaw).slice(0, 120) : undefined;
    const iconTag = el.match(/<icon\s[^>]*>/i)?.[0];
    const icon = iconTag ? attr(iconTag, 'src') : undefined;
    const i = icon && /^https:\/\//i.test(icon) && icon.length < 300 ? icon : undefined;
    (progs[ch] ??= []).push({ s, e, t, d: d || undefined, c: c || undefined, st: st || undefined, i });
    kept++;
  };
  for await (const chunk of chunks) {
    bytes += chunk.length;
    buf += chunk;
    if (!seenTv) {
      if (buf.length < 4096 && !/<tv[\s>]/i.test(buf)) continue;
      if (!looksXmltv(buf)) throw new Error('Eso no parece una guía XMLTV.');
      seenTv = true;
    }
    let pos = 0;
    for (;;) {
      const lt = buf.indexOf('<', pos);
      if (lt < 0) {
        pos = buf.length;
        break;
      }
      const isCh = buf.startsWith('<channel', lt) && /[\s>]/.test(buf[lt + 8] ?? '');
      const isPr = buf.startsWith('<programme', lt) && /[\s>]/.test(buf[lt + 10] ?? '');
      if (!isCh && !isPr) {
        pos = lt + 1;
        continue;
      }
      const close = isCh ? '</channel>' : '</programme>';
      const gt = buf.indexOf('>', lt);
      if (gt < 0) {
        pos = lt;
        break;
      }
      // Elemento vacío <programme … />
      if (buf[gt - 1] === '/') {
        take(buf.slice(lt, gt + 1).replace(/\/>$/, '>'), isCh ? 'channel' : 'programme');
        pos = gt + 1;
        continue;
      }
      const end = buf.indexOf(close, gt);
      if (end < 0) {
        pos = lt;
        break;
      }
      take(buf.slice(lt, end + close.length), isCh ? 'channel' : 'programme');
      pos = end + close.length;
    }
    buf = buf.slice(pos);
    if (buf.length > 2_000_000) buf = buf.slice(-200_000);
    onProgress?.({ bytes, progs: total });
  }
  if (!seenTv) throw new Error('Eso no parece una guía XMLTV.');
  for (const list of Object.values(progs)) list.sort((a, b) => a.s - b.s);
  return { channels: [...channels.values()], progs, total, kept };
}

/** Nombre de canal comparable: sin acentos, calidades ni signos. «La 1 HD» y «LA1» coinciden. */
export function normChannel(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/^\s*(?:(?:es|int|fr|uk|us|mx|ar|br|pt|latam)\s*[:|]|int\s)\s*/, '')
    .replace(/\b(espana|spain)\s*$/, ' ')
    .replace(/\.(tv|es|br|pt|us|uk|mx|ar|fr|it|de)\b(@\w+)?/g, ' ')
    .replace(/@\w+$/, ' ')
    .replace(/\b(f?hd|uhd|sd|4k|8k|hevc|h265|720p?|1080p?|2160p?|backup|alt|opcion \d)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

export interface ChannelRef {
  name: string;
  tvgId?: string;
}

/** Índice para encontrar la guía de cada canal: por tvg-id y, si no, por nombre. */
export function buildIndex(guides: Guide[]) {
  const byId = new Map<string, { g: Guide; id: string }>();
  const byName = new Map<string, { g: Guide; id: string }>();
  for (const g of guides) {
    for (const c of g.channels) {
      if (!g.progs[c.id]?.length) continue;
      if (!byId.has(c.id)) byId.set(c.id, { g, id: c.id });
      for (const n of [c.id, ...c.names]) {
        const k = normChannel(n);
        if (k && !byName.has(k)) byName.set(k, { g, id: c.id });
      }
    }
    // Guías sin bloque <channel>: la clave es el propio id de los programas
    for (const id of Object.keys(g.progs)) {
      if (!byId.has(id)) byId.set(id, { g, id });
      const k = normChannel(id);
      if (k && !byName.has(k)) byName.set(k, { g, id });
    }
  }
  return (c: ChannelRef): Prog[] | undefined => {
    const hit = (c.tvgId && (byId.get(c.tvgId) ?? byName.get(normChannel(c.tvgId)))) || byName.get(normChannel(c.name));
    return hit ? hit.g.progs[hit.id] : undefined;
  };
}

export function nowNext(list: Prog[] | undefined, now: number) {
  if (!list?.length) return { now: undefined, next: undefined, later: [] as Prog[] };
  let i = list.findIndex((p) => p.e > now);
  if (i < 0) return { now: undefined, next: undefined, later: [] as Prog[] };
  const cur = list[i].s <= now ? list[i] : undefined;
  if (cur) i++;
  return { now: cur, next: list[i], later: list.slice(i + 1, i + 5) };
}

export const fmtHour = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

const STALE = 12 * 3600_000;

export function useGuides(pid: string) {
  const key = profileKey(pid, 'tv-epg');
  const [guides, setGuides] = useState<Guide[]>([]);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setReady(false);
    dbGet<Guide[]>(key).then((g) => {
      if (!alive) return;
      setGuides(g ?? []);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const store = useCallback((g: Guide) => {
    setGuides((prev) => {
      const next = [...prev.filter((p) => p.id !== g.id), g];
      dbSet(key, next);
      return next;
    });
  }, [key]);

  const load = useCallback(
    async (src: string | File, name?: string, onProgress?: (p: ParseProgress) => void, chunks?: AsyncIterable<string>) => {
      const url = typeof src === 'string' ? src : undefined;
      const label = (name || (typeof src === 'string' ? new URL(src).pathname.split('/').pop() : src.name) || 'Guía').replace(/(\.xml)?(\.gz)?$/i, '').slice(0, 60);
      setBusy(label);
      try {
        const parsed = await parseXmltv(chunks ?? (await openText(src)), Date.now(), onProgress);
        const g: Guide = { id: 'g-' + hash(url ?? label), name: label, url, updatedAt: new Date().toISOString(), channels: parsed.channels, progs: parsed.progs, total: parsed.total };
        store(g);
        return g;
      } finally {
        setBusy(null);
      }
    },
    [store],
  );

  const remove = useCallback((id: string) => {
    setGuides((prev) => {
      const next = prev.filter((g) => g.id !== id);
      dbSet(key, next);
      return next;
    });
  }, [key]);

  // Las guías por dirección se renuevan solas si tienen más de 12 horas.
  useEffect(() => {
    if (!ready || busy) return;
    const old = guides.find((g) => g.url && Date.now() - Date.parse(g.updatedAt) > STALE);
    if (old?.url) load(old.url, old.name).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const find = useMemo(() => buildIndex(guides), [guides]);
  /** Todos los canales de todas las guías, en su orden y sin repetir. */
  const all = useMemo(() => {
    const seen = new Set<string>();
    const out: { key: string; id: string; name: string; icon?: string; progs: Prog[] }[] = [];
    for (const g of guides) {
      const known = new Set(g.channels.map((c) => c.id));
      const rows = [...g.channels, ...Object.keys(g.progs).filter((id) => !known.has(id)).map((id) => ({ id, names: [id] as string[], icon: undefined as string | undefined }))];
      for (const c of rows) {
        const progs = g.progs[c.id];
        if (!progs?.length) continue;
        const k = normChannel(c.names[0] ?? c.id) || c.id;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ key: g.id + '|' + c.id, id: c.id, name: c.names[0] ?? c.id, icon: c.icon, progs });
      }
    }
    return out;
  }, [guides]);
  return { guides, ready, now, busy, load, remove, find, all };
}
