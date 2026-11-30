import { teamKey } from './normalize';
import { madridDayKey } from './time';
import type { Match, Sport, Team } from './types';

export type GalleryMode = 'destacados' | 'proximos' | 'resultados';

const H = 3600_000;

/** Clave estable de un equipo para «seguir» (deporte + nombre normalizado). */
export const favKey = (sport: Sport, team: Team) => `${sport}|${teamKey(sport, team.name)}`;

export const hasFav = (m: Match, favTeams: string[]) => favTeams.includes(favKey(m.sport, m.home)) || favTeams.includes(favKey(m.sport, m.away));

/** Orden dentro de los favoritos: los que se siguen antes en la lista mandan. */
const favRank = (m: Match, favTeams: string[]) => {
  const i = Math.min(...[favKey(m.sport, m.home), favKey(m.sport, m.away)].map((k) => favTeams.indexOf(k)).map((x) => (x < 0 ? 999 : x)));
  return i;
};

export function inScope(m: Match, sport: Sport, comp?: string) {
  return m.sport === sport && (!comp || m.comp === comp);
}

/**
 * Lista de la galería.
 * - destacados: favoritos, en directo, lo último que ha terminado y lo próximo.
 * - proximos: todo lo programado, por hora.
 * - resultados: lo terminado, del más reciente al más antiguo.
 */
export function gallery(matches: Match[], sport: Sport, opts: { mode?: GalleryMode; favTeams?: string[]; comp?: string; now?: number } = {}): Match[] {
  const { mode = 'destacados', favTeams = [], comp, now = Date.now() } = opts;
  const list = matches.filter((m) => inScope(m, sport, comp));
  const t = (m: Match) => Date.parse(m.start);
  const byFav = (a: Match, b: Match) => favRank(a, favTeams) - favRank(b, favTeams);
  if (mode === 'proximos') return list.filter((m) => m.status === 'scheduled').sort((a, b) => byFav(a, b) || t(a) - t(b));
  if (mode === 'resultados') return list.filter((m) => m.status === 'final').sort((a, b) => byFav(a, b) || t(b) - t(a));

  const live = list.filter((m) => m.status === 'live');
  const recent = list.filter((m) => m.status === 'final' && now - t(m) < 48 * H).sort((a, b) => t(b) - t(a));
  const soon = list.filter((m) => m.status === 'scheduled' && t(m) - now < 96 * H).sort((a, b) => t(a) - t(b));
  let picked = [...live, ...recent, ...soon];
  if (picked.length < 3) {
    // Parón o pretemporada: lo más cercano que haya en ambos sentidos.
    const rest = list.filter((m) => !picked.includes(m)).sort((a, b) => Math.abs(t(a) - now) - Math.abs(t(b) - now));
    picked = [...picked, ...rest.slice(0, 8 - picked.length)];
  }
  // Los partidos de equipos seguidos van primero, manteniendo el orden anterior dentro de cada grupo.
  const favs = picked.filter((m) => hasFav(m, favTeams)).sort(byFav);
  return [...favs, ...picked.filter((m) => !hasFav(m, favTeams))];
}

export function sections(matches: Match[], sport: Sport, opts: { comp?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const today = madridDayKey(now);
  const list = matches.filter((m) => inScope(m, sport, opts.comp)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const weekAhead = now.getTime() + 8 * 24 * H;
  return {
    live: list.filter((m) => m.status === 'live'),
    today: list.filter((m) => m.status === 'scheduled' && madridDayKey(m.start) === today),
    // Del calendario en tiempo real, la próxima semana; lo que añades tú, siempre.
    upcoming: list.filter((m) => m.status === 'scheduled' && madridDayKey(m.start) > today && (!m.live || Date.parse(m.start) < weekAhead)),
    results: list
      .filter((m) => m.status === 'final' && now.getTime() - Date.parse(m.start) < 4 * 24 * H)
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start)),
  };
}
