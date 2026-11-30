/**
 * Asignación automática de enlaces a partidos a partir del texto que pega el usuario
 * (la línea donde aparece el enlace y las palabras de la propia dirección).
 * No visita ninguna web: solo analiza lo que se pega.
 */
import { knownTeam, plain } from './normalize';
import { madridDayKey } from './time';
import type { Match, SourceKind, Sport, Team } from './types';
import { checkUrl, domainOf } from './url';

/** Deduce el tipo de fuente y un nombre legible a partir del enlace. */
export function detectLink(url: string): { kind: SourceKind; provider: string } {
  const lower = url.toLowerCase().split('?')[0];
  let kind: SourceKind = 'external';
  if (/\.(m3u8|mp4|m4v|webm)$/.test(lower)) kind = 'video';
  else if (/^https:\/\/(www\.)?(youtube\.com\/(watch|embed|live)|youtu\.be\/|player\.vimeo\.com|vimeo\.com\/\d)/.test(lower)) kind = 'embed';
  const host = domainOf(url);
  const name = host.split('.').slice(-2, -1)[0] ?? host;
  const provider = name === 'youtube' || name === 'youtu' ? 'YouTube' : name.charAt(0).toUpperCase() + name.slice(1);
  return { kind, provider: provider || 'Mi enlace' };
}

export interface FoundLink {
  url: string;
  /** Texto de la línea (sin el enlace) y palabras de la dirección. */
  context: string;
  error?: string;
}

/** Saca los enlaces de un texto pegado, cada uno con su contexto. */
export function extractLinks(text: string): FoundLink[] {
  const out: FoundLink[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    // Solo esquemas de enlace (los peligrosos también, para poder rechazarlos con un aviso).
    const urls = line.match(/\b(?:https?|javascript|data|vbscript|file|blob|ftp):[^\s<>"'`]+/gi) ?? [];
    const rest = urls.reduce((t, u) => t.replace(u, ' '), line);
    for (const raw of urls) {
      const url = raw.replace(/[),.;]+$/, '');
      if (seen.has(url)) continue;
      seen.add(url);
      const check = checkUrl(url);
      let pathWords = '';
      try {
        const u = new URL(url);
        pathWords = decodeURIComponent(`${u.pathname} ${u.search}`).replace(/[-_/.+=?&%#:]+/g, ' ');
      } catch {
        /* dirección no válida */
      }
      out.push({ url, context: `${rest} ${pathWords}`.trim(), error: check.ok ? undefined : check.reason });
    }
  }
  return out;
}

const STOP = new Set(['club', 'real', 'city', 'united', 'sport', 'athletic', 'calcio', 'football', 'futbol', 'deportivo', 'sporting', 'fc', 'cf', 'sc', 'ac', 'as', 'de', 'del', 'la', 'el', 'new', 'san', 'los', 'las', 'york']);

/** Términos con los que se puede reconocer a un equipo en un texto. */
function teamTerms(sport: Sport, team: Team): string[] {
  const terms = new Set<string>();
  const add = (t: string) => {
    const p = plain(t);
    if (!p) return;
    if (p.includes(' ')) terms.add(p);
    else if (p.length >= 4 && !STOP.has(p)) terms.add(p);
  };
  add(team.name);
  for (const w of plain(team.name).split(' ')) add(w);
  if (team.short.length >= 3) terms.add(team.short.toLowerCase());
  const known = knownTeam(sport, team.name);
  for (const a of known?.aliases ?? []) add(a);
  return [...terms];
}

const has = (hay: string, term: string) => hay.includes(` ${term} `);

const DATE_RES: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/, (m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`],
  [/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/, (m) => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`],
  [/\b(20\d{2})(\d{2})(\d{2})\b/, (m) => `${m[1]}-${m[2]}-${m[3]}`],
];

export function dateHint(context: string): string | null {
  for (const [re, f] of DATE_RES) {
    const m = context.match(re);
    if (m) {
      const d = f(m);
      if (d && !Number.isNaN(Date.parse(d))) return d;
    }
  }
  return null;
}

export interface MatchGuess {
  match: Match | null;
  /** «seguro»: los dos equipos; «dudoso»: solo uno o varios candidatos; «ninguno». */
  confidence: 'seguro' | 'dudoso' | 'ninguno';
  candidates: Match[];
}

export function guessMatch(context: string, matches: Match[], now = Date.now()): MatchGuess {
  const hay = ` ${plain(context)} `;
  const sportHint: Sport | null = /\b(nfl|super bowl|touchdown)\b/.test(hay) ? 'nfl' : /\b(laliga|liga|futbol|soccer|champions|premier|serie a|bundesliga|ligue|copa)\b/.test(hay) ? 'futbol' : null;
  const day = dateHint(context);
  const scored = matches
    .filter((m) => !sportHint || m.sport === sportHint)
    .map((m) => {
      const h = teamTerms(m.sport, m.home).some((t) => has(hay, t));
      const a = teamTerms(m.sport, m.away).some((t) => has(hay, t));
      let score = (h ? 1 : 0) + (a ? 1 : 0);
      if (score && day) score += madridDayKey(m.start) === day ? 0.5 : -0.75;
      // Desempate: en juego, después lo más cercano en el tiempo (lo jugado pesa algo más).
      const dt = Math.abs(Date.parse(m.start) - now) / 3600_000;
      const time = m.status === 'live' ? 0 : m.status === 'final' ? dt * 0.8 : dt;
      return { m, score, both: h && a, time };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.time - b.time);
  if (!scored.length) return { match: null, confidence: 'ninguno', candidates: [] };
  const top = scored[0];
  const rivals = scored.filter((x) => x.score === top.score);
  const sure = top.both && (rivals.length === 1 || !!day || rivals.every((x) => x === top || x.time > top.time + 72));
  return { match: top.m, confidence: sure ? 'seguro' : 'dudoso', candidates: scored.slice(0, 6).map((x) => x.m) };
}

/** Preferencias recordadas por web: nombre, tipo e idioma. */
export interface SourceRule {
  provider: string;
  kind: SourceKind;
  lang: string;
}
