import { useState } from 'react';
import { COMPETITIONS, compOf, compsOf } from '../data/competitions';
import { hrefFor, type Route } from '../lib/router';
import { useStore } from '../lib/store';
import { fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { IconPin, IconRetry, IconTrophy, IconTvMini } from './icons';

/** Escudo de competición (fijo de ESPN o el que llegue con los datos) o monograma con su color. */
export function CompLogo({ id, size = 26 }: { id: string; size?: number }) {
  const { data } = useStore();
  const comp = COMPETITIONS.find((c) => c.id === id);
  const logo = comp?.logo ?? data.logos[id];
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="comp-logo" style={{ ['--accent' as string]: comp?.accent ?? '#ffb000', ['--size' as string]: `${size}px` }} aria-hidden="true">
      {logo && broken !== logo ? <img decoding="async" src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(logo)} /> : <span>{(comp?.short ?? '?').slice(0, 2)}</span>}
    </span>
  );
}

/** Etiqueta de la competición de un partido, con su escudo y su color. */
export function CompBadge({ match, size = 18, full = false }: { match: Pick<Match, 'sport' | 'comp' | 'competition'>; size?: number; full?: boolean }) {
  const comp = compOf(match);
  if (!comp) return <span className="comp-badge">{match.competition}</span>;
  return (
    <span className="comp-badge" data-kind={comp.kind} data-comp={comp.id} style={{ ['--accent' as string]: comp.accent }} title={match.competition}>
      <CompLogo id={comp.id} size={size} />
      <span>{full ? match.competition : comp.short}</span>
    </span>
  );
}

export function DataStatus() {
  const { data, refreshLive, matches } = useStore();
  const anyLive = matches.some((m) => m.live && m.status === 'live');
  if (data.mode === 'demo')
    return (
      <span className="data-status" data-state="demo">
        Modo demo
      </span>
    );
  if (data.status === 'loading')
    return (
      <span className="data-status" data-state="loading">
        <span className="dot" aria-hidden="true" />
        Sintonizando
      </span>
    );
  if (data.status === 'error')
    return (
      <span className="data-status" data-state="error" role="status">
        <span className="ds-label">Sin datos en vivo, mostrando la demo</span>
        <button type="button" onClick={refreshLive} aria-label="Reintentar">
          <IconRetry />
        </button>
      </span>
    );
  return (
    <span className="data-status" data-state={anyLive ? 'live' : 'ok'} title={data.failed.length ? `Sin datos de: ${data.failed.join(', ')}` : undefined}>
      <span className="dot" aria-hidden="true" />
      <span className="ds-label">{data.stale ? 'Copia guardada' : 'Datos en vivo'}</span>
      {data.updatedAt && <span className="num muted">{fmtTime(data.updatedAt)}</span>}
      <button type="button" onClick={refreshLive} aria-label="Actualizar ahora">
        <IconRetry />
      </button>
    </span>
  );
}

export function SubNav({ route }: { route: Extract<Route, { name: 'home' | 'standings' | 'map' }> }) {
  const { matches, data } = useStore();
  const sport: Sport = route.sport;
  const view = route.name;
  const comps = compsOf(sport);
  // En fútbol solo se ofrecen competiciones con partidos o con clasificación.
  const withMatches = new Set(matches.filter((m) => m.sport === sport).map((m) => m.comp));
  const visible = sport === 'futbol' ? comps.filter((c) => (view === 'home' ? withMatches.has(c.id) || data.status === 'ok' : c.kind !== 'cup' || withMatches.has(c.id))) : [];
  const active = route.comp;
  const compFor = sport === 'futbol' ? (active ?? 'esp.1') : 'nfl';
  return (
    <nav className="subnav" aria-label="Secciones">
      <div className="subnav-row">
        <div className="subnav-tabs" role="tablist" data-view={view}>
          <span className="tab-thumb" aria-hidden="true" />
          <a role="tab" aria-selected={view === 'home'} href={hrefFor({ name: 'home', sport, comp: view !== 'home' && sport === 'futbol' ? active : undefined })}>
            <IconTvMini /> Partidos
          </a>
          <a role="tab" aria-selected={view === 'standings'} href={hrefFor({ name: 'standings', sport, comp: compFor })}>
            <IconTrophy /> Clasificación
          </a>
          <a role="tab" aria-selected={view === 'map'} href={hrefFor({ name: 'map', sport, comp: compFor })} data-testid="tab-mapa">
            <IconPin /> Mapa
          </a>
        </div>
        <DataStatus />
      </div>
      {sport === 'futbol' && visible.length > 0 && (
        <div className="comp-strip" role="list">
          {view === 'home' && (
            <a role="listitem" className="comp-chip" aria-current={!active ? 'page' : undefined} href={hrefFor({ name: 'home', sport })} style={{ ['--accent' as string]: '#ffb000' }}>
              Todas
            </a>
          )}
          {visible.map((c) => (
            <a
              key={c.id}
              role="listitem"
              className="comp-chip"
              aria-current={active === c.id ? 'page' : undefined}
              href={hrefFor({ name: view, sport, comp: c.id })}
              style={{ ['--accent' as string]: c.accent }}
              data-comp={c.id}
            >
              <CompLogo id={c.id} size={22} />
              {c.short}
            </a>
          ))}
        </div>
      )}
    </nav>
  );
}
