import { KNOWN_TEAMS, type KnownTeam } from '../data/teams';
import type { Sport, Team } from './types';

const STOP = new Set(['fc', 'cf', 'cd', 'sc', 'afc', 'ssc', 'club', 'de', 'del', 'the', 'football']);

/** Minúsculas, sin acentos ni signos. «Atlético de Madrid» → «atletico de madrid». */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripStop(text: string) {
  return text
    .split(' ')
    .filter((t) => t && !STOP.has(t))
    .join(' ');
}

const ALIAS = new Map<string, KnownTeam>();
for (const sport of ['nfl', 'futbol'] as Sport[]) {
  for (const t of KNOWN_TEAMS.filter((k) => k.sport === sport)) {
    for (const a of [t.name, ...t.aliases]) {
      ALIAS.set(`${sport}|${plain(a)}`, t);
      ALIAS.set(`${sport}|${stripStop(plain(a))}`, t);
    }
  }
}

/**
 * Clave base de un equipo: alias conocidos y luego texto normalizado.
 * `learned` añade alias aprendidos de correcciones manuales.
 */
export function teamKey(sport: Sport, name: string, learned?: Map<string, string>): string {
  const p = plain(name);
  const known = ALIAS.get(`${sport}|${p}`) ?? ALIAS.get(`${sport}|${stripStop(p)}`);
  const key = known ? known.key : stripStop(p) || p;
  return learned?.get(`${sport}|${key}`) ?? key;
}

/** Equipo conocido a partir de cualquiera de sus nombres. */
export function knownTeam(sport: Sport, name: string): KnownTeam | undefined {
  const p = plain(name);
  return ALIAS.get(`${sport}|${p}`) ?? ALIAS.get(`${sport}|${stripStop(p)}`);
}

/** Nombre y abreviatura para mostrar, completando lo que falte con el catálogo de equipos. */
export function canonicalTeam(sport: Sport, input: Partial<Team> & { name: string }): Team {
  const p = plain(input.name);
  const known = ALIAS.get(`${sport}|${p}`) ?? ALIAS.get(`${sport}|${stripStop(p)}`);
  const name = known?.name ?? input.name.trim();
  const short = (input.short?.trim() || known?.short || initials(name)).toUpperCase().slice(0, 4);
  return { name, short };
}

function initials(name: string) {
  const words = stripStop(plain(name)).split(' ').filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 3);
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('');
}

/** Similitud aproximada entre dos nombres para proponer uniones dudosas. */
export function similar(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return Math.min(a.length, b.length) >= 3;
  const ta = new Set(a.split(' '));
  const tb = new Set(b.split(' '));
  const inter = [...ta].filter((t) => tb.has(t)).length;
  return inter / new Set([...ta, ...tb]).size >= 0.5;
}

export function hash(text: string): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(36);
}

export function slug(text: string) {
  return plain(text).replace(/ /g, '-').slice(0, 60);
}
