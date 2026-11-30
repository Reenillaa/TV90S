import { madridDayKey } from './time';
import type { Match, Sport } from './types';

const ORDER = { live: 0, scheduled: 1, final: 2 } as const;

/** Orden de la galería: en directo, luego próximos por hora, luego finalizados recientes. */
export function gallery(matches: Match[], sport: Sport, now = Date.now()): Match[] {
  return matches
    .filter((m) => m.sport === sport)
    .filter((m) => m.status !== 'final' || now - Date.parse(m.start) < 30 * 3600_000)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.status === 'final' ? Date.parse(b.start) - Date.parse(a.start) : Date.parse(a.start) - Date.parse(b.start)));
}

export function sections(matches: Match[], sport: Sport, now = new Date()) {
  const today = madridDayKey(now);
  const list = matches.filter((m) => m.sport === sport).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return {
    live: list.filter((m) => m.status === 'live'),
    today: list.filter((m) => m.status !== 'live' && madridDayKey(m.start) === today),
    upcoming: list.filter((m) => m.status === 'scheduled' && madridDayKey(m.start) > today),
  };
}
