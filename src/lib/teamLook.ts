import { useEffect, useState } from 'react';
import { knownTeam } from './normalize';
import type { Sport, Team } from './types';

export interface TeamLook {
  /** Color del texto sobre c1 (blanco o carbón según contraste). */
  ink: string;
  c1: string;
  c2: string;
  /** Color más vivo de los dos, para brillos y franjas. */
  glow: string;
  logo: string | null;
  city?: string;
}

function hueOf(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return [0, s, l];
}

/** Vivacidad aproximada: saturado y ni casi negro ni casi blanco. */
function vivid(c: string) {
  if (!c.startsWith('#')) return 0.5;
  const [, s, l] = hexToHsl(c);
  return s * (1 - Math.abs(l - 0.5) * 1.6);
}

function luminance(c: string) {
  if (!c.startsWith('#')) return 0.1;
  const n = parseInt(c.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Miniatura directa en upload.wikimedia.org a partir de la ruta guardada en el catálogo de equipos. */
export const thumbUrl = (path: string) => {
  const file = path.split('/').pop()!;
  const dir = path.split('/').map(encodeURIComponent).join('/');
  return `https://upload.wikimedia.org/wikipedia/${dir}/330px-${encodeURIComponent(file)}.png`;
};

/** Escudo localizado en tiempo de ejecución: Special:FilePath redirige a la miniatura. */
export const wikiLogo = (file: string, width = 330) => `https://en.wikipedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;

export function teamLook(sport: Sport, team: Team, wikiFiles?: Record<string, string>): TeamLook {
  const known = knownTeam(sport, team.name);
  let c1: string;
  let c2: string;
  if (team.colors) [c1, c2] = team.colors;
  else if (known) [c1, c2] = known.colors;
  else {
    // Equipo desconocido: colores estables derivados del nombre.
    const h = hueOf(team.name.toLowerCase());
    c1 = `hsl(${h} 62% 34%)`;
    c2 = `hsl(${(h + 48) % 360} 70% 56%)`;
  }
  const glow = vivid(c2) > vivid(c1) + 0.08 ? c2 : c1;
  const resolved = known && !known.logo ? wikiFiles?.[known.key] : undefined;
  const logo = team.logo ?? (known?.logo ? thumbUrl(known.logo) : resolved ? wikiLogo(resolved) : null);
  const ink = luminance(c1) > 0.4 ? '#111111' : '#ffffff';
  return { ink, c1, c2, glow, logo, city: known?.city };
}

/* Preferencia: mostrar escudos oficiales (se cargan de Wikipedia, no van en el build). */
const PREF = 'tele90:escudos';
const listeners = new Set<(v: boolean) => void>();

export function logosEnabled(): boolean {
  try {
    return localStorage.getItem(PREF) !== 'off';
  } catch {
    return true;
  }
}

export function setLogosEnabled(v: boolean) {
  try {
    localStorage.setItem(PREF, v ? 'on' : 'off');
  } catch {
    /* sin almacenamiento */
  }
  listeners.forEach((l) => l(v));
}

export function useLogosEnabled() {
  const [v, setV] = useState(logosEnabled);
  useEffect(() => {
    listeners.add(setV);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

/** Variables CSS con los colores de los dos equipos. */
export function matchVars(sport: Sport, home: Team, away: Team): Record<string, string> {
  const h = teamLook(sport, home);
  const a = teamLook(sport, away);
  return { '--home-1': h.c1, '--home-2': h.c2, '--home-glow': h.glow, '--away-1': a.c1, '--away-2': a.c2, '--away-glow': a.glow };
}
