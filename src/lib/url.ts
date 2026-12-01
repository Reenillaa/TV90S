/**
 * Validación de URLs importadas. Solo se aceptan https (y rutas relativas de la
 * propia app para los recursos de demostración). Se rechazan esquemas
 * ejecutables o locales: javascript:, data:, vbscript:, file:, blob:…
 */
const BLOCKED = /^(javascript|data|vbscript|file|blob|about|chrome|ms-[a-z-]+):/i;

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };

export function checkUrl(raw: unknown, { allowRelative = false } = {}): UrlCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'La URL no es texto.' };
  const value = raw.trim();
  if (!value) return { ok: false, reason: 'Falta la URL.' };
  if (value.length > 2048) return { ok: false, reason: 'La URL es demasiado larga.' };
  if (/[\u0000-\u001f\s]/.test(value)) return { ok: false, reason: 'La URL contiene espacios o caracteres de control.' };
  if (BLOCKED.test(value)) return { ok: false, reason: 'Esquema no permitido.' };
  if (allowRelative && /^(\.\/|\/(?!\/))?[\w-]+(\/[\w.-]+)*\.[\w]+$/.test(value) && !value.includes('..')) {
    return { ok: true, url: value };
  }
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return { ok: false, reason: 'No es una URL válida.' };
  }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Solo se admiten enlaces https.' };
  if (u.username || u.password) return { ok: false, reason: 'La URL no puede incluir usuario o contraseña.' };
  return { ok: true, url: u.toString() };
}

export function domainOf(url: string): string {
  try {
    return new URL(url, location.href).hostname.replace(/^www\./, '');
  } catch {
    return 'desconocido';
  }
}

export function isRelative(url: string) {
  return !/^https?:/i.test(url);
}

/** Clave estable de una URL para deduplicar fuentes. */
export function urlKey(url: string): string {
  try {
    const u = new URL(url, 'https://local.tele90/');
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !/^utm_|^fbclid$|^gclid$/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const q = params.map(([k, v]) => `${k}=${v}`).join('&');
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${q ? '?' + q : ''}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** Convierte una URL de vídeo de YouTube en su URL oficial de incrustación. */
export function toEmbedUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else if (u.pathname.startsWith('/embed/')) id = u.pathname.split('/')[2];
      else if (u.pathname.startsWith('/live/')) id = u.pathname.split('/')[2];
    }
    if (id && /^[\w-]{6,20}$/.test(id)) {
      return `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
    }
    if (host === 'vimeo.com' && /^\/\d+$/.test(u.pathname)) return `https://player.vimeo.com/video${u.pathname}`;
  } catch {
    /* se devuelve tal cual */
  }
  return url;
}

export function isYouTubeEmbed(url: string) {
  return /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//.test(url);
}

export function guessFormat(url: string): 'hls' | 'ts' | 'mp4' | 'webm' | 'auto' {
  const path = url.split('?')[0].toLowerCase();
  if (path.endsWith('.m3u8')) return 'hls';
  // MPEG-TS: «.ts» o rutas de directo que acaban en un número (/usuario/clave/1234)
  if (path.endsWith('.ts') || /\/\d+$/.test(path) || /[?&](output|extension)=(ts|mpegts)\b/i.test(url)) return 'ts';
  if (path.endsWith('.mp4') || path.endsWith('.m4v')) return 'mp4';
  if (path.endsWith('.webm')) return 'webm';
  return 'auto';
}

/** Resuelve rutas relativas de demo contra la base de la app (sirve en / y en /<repo>/). */
export function resolveAppUrl(url: string) {
  if (!isRelative(url)) return url;
  const base = new URL(import.meta.env.BASE_URL, location.origin);
  return new URL(url.replace(/^\.?\//, ''), base).toString();
}
