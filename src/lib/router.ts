import { useEffect, useState } from 'react';
import type { Sport } from './types';

export type Route =
  | { name: 'home'; sport: Sport }
  | { name: 'match'; id: string }
  | { name: 'catalog'; tab?: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const [head, arg] = path.split('/');
  if (head === 'partido' && arg) return { name: 'match', id: decodeURIComponent(arg) };
  if (head === 'catalogo') return { name: 'catalog', tab: arg };
  if (head === 'futbol') return { name: 'home', sport: 'futbol' };
  return { name: 'home', sport: 'nfl' };
}

export function hrefFor(route: Route): string {
  if (route.name === 'match') return `#/partido/${encodeURIComponent(route.id)}`;
  if (route.name === 'catalog') return route.tab ? `#/catalogo/${route.tab}` : '#/catalogo';
  return route.sport === 'futbol' ? '#/futbol' : '#/';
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
