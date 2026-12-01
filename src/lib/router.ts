import { useEffect, useState } from 'react';
import { compById } from '../data/competitions';
import type { Sport } from './types';

export type Route =
  | { name: 'home'; sport: Sport; comp?: string }
  | { name: 'standings'; sport: Sport; comp?: string }
  | { name: 'map'; sport: Sport; comp?: string }
  | { name: 'match'; id: string }
  | { name: 'catalog'; tab?: string }
  | { name: 'tv'; join?: string }
  | { name: 'calendar'; sport?: Sport; month?: string }
  | { name: 'teams'; sport?: Sport };

/**
 * #/                         NFL, partidos
 * #/nfl/clasificacion        NFL, clasificación y playoffs
 * #/futbol                   Fútbol, todas las competiciones
 * #/futbol/esp.1             Fútbol, solo LaLiga
 * #/futbol/clasificacion/esp.1
 * #/nfl/mapa   #/futbol/mapa/esp.1
 * #/partido/<id>   #/catalogo/<pestaña>
 * #/calendario[/nfl|futbol|todo][/AAAA-MM]   #/equipos[/nfl|futbol]
 */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, a, b] = parts;
  if (head === 'partido' && a) return { name: 'match', id: a };
  if (head === 'catalogo') return { name: 'catalog', tab: a };
  if (head === 'tv') return a === 'nube' && b ? { name: 'tv', join: b } : { name: 'tv' };
  if (head === 'calendario') return { name: 'calendar', sport: a === 'nfl' || a === 'futbol' ? a : undefined, month: /^\d{4}-\d{2}$/.test(b ?? '') ? b : undefined };
  if (head === 'equipos') return { name: 'teams', sport: a === 'nfl' || a === 'futbol' ? a : undefined };
  if (head === 'futbol') {
    if (a === 'clasificacion') return { name: 'standings', sport: 'futbol', comp: compById(b)?.sport === 'futbol' ? b : 'esp.1' };
    if (a === 'mapa') return { name: 'map', sport: 'futbol', comp: compById(b)?.sport === 'futbol' ? b : 'esp.1' };
    return { name: 'home', sport: 'futbol', comp: compById(a)?.sport === 'futbol' ? a : undefined };
  }
  if (head === 'nfl' && a === 'clasificacion') return { name: 'standings', sport: 'nfl', comp: 'nfl' };
  if (head === 'nfl' && a === 'mapa') return { name: 'map', sport: 'nfl', comp: 'nfl' };
  return { name: 'home', sport: 'nfl' };
}

export function hrefFor(route: Route): string {
  switch (route.name) {
    case 'match':
      return `#/partido/${encodeURIComponent(route.id)}`;
    case 'catalog':
      return route.tab ? `#/catalogo/${route.tab}` : '#/catalogo';
    case 'tv':
      return '#/tv';
    case 'calendar':
      return `#/calendario${route.sport ? `/${route.sport}` : route.month ? '/todo' : ''}${route.month ? `/${route.month}` : ''}`;
    case 'teams':
      return `#/equipos${route.sport ? `/${route.sport}` : ''}`;
    case 'standings':
      return route.sport === 'nfl' ? '#/nfl/clasificacion' : `#/futbol/clasificacion/${route.comp ?? 'esp.1'}`;
    case 'map':
      return route.sport === 'nfl' ? '#/nfl/mapa' : `#/futbol/mapa/${route.comp ?? 'esp.1'}`;
    default:
      return route.sport === 'futbol' ? (route.comp ? `#/futbol/${route.comp}` : '#/futbol') : '#/';
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function navigate(route: Route, { replace = false } = {}) {
  const href = hrefFor(route);
  if (replace) history.replaceState(history.state, '', href);
  else history.pushState(history.state, '', href);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
