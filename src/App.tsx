import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Header } from './components/Header';
import { useReducedMotion, withViewTransition } from './lib/env';
import { useMotion } from './lib/motion';
import { startCloud } from './lib/cloud';
import { hrefFor, parseHash, type Route } from './lib/router';
import { useStore } from './lib/store';
import type { Match, Sport } from './lib/types';
import { CatalogPage } from './pages/CatalogPage';
import { Home } from './pages/Home';
import { MatchPage } from './pages/MatchPage';
import { StandingsPage } from './pages/StandingsPage';
import { MapPage } from './pages/MapPage';
import { TvPage } from './pages/TvPage';
import { CalendarPage } from './pages/CalendarPage';
import { TeamsPage } from './pages/TeamsPage';

interface ReturnPoint {
  key: string;
  scrollY: number;
  sport: Sport;
}

const SEL_KEY = 'tele90:seleccion';
const readSession = <T,>(k: string, fallback: T): T => {
  try {
    const v = sessionStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const writeSession = (k: string, v: unknown) => {
  try {
    sessionStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sin almacenamiento de sesión */
  }
};

export default function App() {
  const reduced = useReducedMotion();
  useMotion(reduced);
  useEffect(() => {
    startCloud();
  }, []);
  const { matches, ready } = useStore();
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const [lastSport, setLastSport] = useState<Sport>(() => (route.name === 'home' || route.name === 'standings' || route.name === 'map' ? route.sport : 'nfl'));
  const [selected, setSelected] = useState<Partial<Record<Sport, string>>>(() => readSession(SEL_KEY, {}));
  const [sourceSel, setSourceSel] = useState<Record<string, string>>(() => readSession('tele90:fuentes', {}));
  const returnRef = useRef<ReturnPoint | null>(null);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const apply = useCallback((next: Route) => {
    withViewTransition(() => {
      flushSync(() => {
        setRoute(next);
        if (next.name === 'home' || next.name === 'standings' || next.name === 'map') setLastSport(next.sport);
      });
    }, reducedRef.current);
  }, []);

  useEffect(() => {
    const on = () => apply(parseHash(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, [apply]);

  const go = useCallback(
    (next: Route, state?: unknown) => {
      history.pushState(state ?? null, '', hrefFor(next));
      apply(next);
    },
    [apply],
  );

  useEffect(() => writeSession(SEL_KEY, selected), [selected]);
  useEffect(() => writeSession('tele90:fuentes', sourceSel), [sourceSel]);

  const openMatch = useCallback(
    (m: Match, el: HTMLElement | null, focusKey: string) => {
      document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((n) => (n.style.viewTransitionName = ''));
      if (el) el.style.viewTransitionName = 'match-screen';
      returnRef.current = { key: focusKey, scrollY: window.scrollY, sport: m.sport };
      if (focusKey.startsWith('tv-')) setSelected((s) => ({ ...s, [m.sport]: m.id }));
      go({ name: 'match', id: m.id }, { fromHome: true });
    },
    [go],
  );

  const back = useCallback(() => {
    const st = history.state as { fromHome?: boolean } | null;
    if (st?.fromHome) history.back();
    else go({ name: 'home', sport: route.name === 'match' ? (matches.find((x) => x.id === route.id)?.sport ?? lastSport) : lastSport });
  }, [go, route, matches, lastSport]);

  // Al entrar en una ficha, empezar arriba. Al volver, recuperar scroll, selección y foco.
  useLayoutEffect(() => {
    if (route.name === 'match' || route.name === 'catalog' || route.name === 'standings' || route.name === 'map' || route.name === 'tv' || route.name === 'calendar' || route.name === 'teams') {
      window.scrollTo(0, 0);
      return;
    }
    const ret = returnRef.current;
    if (!ret) return;
    returnRef.current = null;
    window.scrollTo(0, ret.scrollY);
    const target = document.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(ret.key)}"]`) ?? document.querySelector<HTMLElement>('[data-focus-key="hero"]');
    const named = document.querySelector<HTMLElement>(`[data-vt-key="${CSS.escape(ret.key)}"]`);
    if (named) {
      named.style.viewTransitionName = 'match-screen';
      setTimeout(() => (named.style.viewTransitionName = ''), 700);
    }
    target?.focus({ preventScroll: true });
  }, [route]);

  const sport: Sport | null = route.name === 'home' || route.name === 'standings' || route.name === 'map' ? route.sport : route.name === 'match' ? (matches.find((m) => m.id === route.id)?.sport ?? null) : null;
  // Deporte y pantalla en <html>: el fondo cambia de color sin selectores :has() caros
  useEffect(() => {
    const el = document.documentElement;
    if (sport) el.dataset.sport = sport;
    else delete el.dataset.sport;
    el.dataset.page = route.name;
  }, [sport, route.name]);

  return (
    <>
      <Header
        sport={sport ?? (route.name === 'catalog' || route.name === 'tv' || route.name === 'calendar' || route.name === 'teams' ? ((route.name === 'calendar' || route.name === 'teams') && route.sport) || null : lastSport)}
        onSport={(s) => go({ name: 'home', sport: s })}
        tvActive={route.name === 'tv'}
        active={route.name === 'calendar' ? 'calendar' : route.name === 'teams' ? 'teams' : route.name === 'catalog' ? 'catalog' : undefined}
      />
      {route.name === 'map' && <MapPage sport={route.sport} comp={route.comp} />}
      {route.name === 'standings' && <StandingsPage sport={route.sport} comp={route.comp} onOpen={(m) => openMatch(m, null, 'standings')} />}
      {route.name === 'home' && (
        <Home
          sport={route.sport}
          comp={route.comp}
          reduced={reduced}
          selectedId={selected[route.sport]}
          onSelect={(s, id) => setSelected((prev) => (prev[s] === id ? prev : { ...prev, [s]: id }))}
          onOpen={openMatch}
        />
      )}
      {route.name === 'match' && (ready || matches.some((m) => m.id === route.id)) && (
        <MatchPage
          match={matches.find((m) => m.id === route.id)}
          selectedSource={sourceSel[route.id]}
          onSelectSource={(mid, sid) => setSourceSel((p) => ({ ...p, [mid]: sid }))}
          onBack={back}
        />
      )}
      {route.name === 'catalog' && <CatalogPage tab={route.tab} />}
      {route.name === 'tv' && <TvPage join={route.join} />}
      {route.name === 'calendar' && <CalendarPage sport={route.sport} month={route.month} onOpen={(m) => openMatch(m, null, 'calendar')} />}
      {route.name === 'teams' && <TeamsPage sport={route.sport} onOpen={(m) => openMatch(m, null, 'teams')} />}
    </>
  );
}
