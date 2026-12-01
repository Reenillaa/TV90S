import { lazy, Suspense, useMemo } from 'react';
import { TeamLogo } from '../components/bits';
import { IconStar } from '../components/icons';
import type { MapTeam } from '../components/map/TeamMap';
import { CompLogo, SubNav } from '../components/SubNav';
import { compById } from '../data/competitions';
import { NFL_GEO, soccerGeo } from '../data/geo';
import { favKey } from '../lib/agenda';
import { pct } from '../lib/live/odds';
import { useStandings } from '../lib/live/standings';
import { hrefFor } from '../lib/router';
import { useStore } from '../lib/store';
import { teamLook } from '../lib/teamLook';
import type { Sport, Team } from '../lib/types';

const TeamMap = lazy(() => import('../components/map/TeamMap'));

/** País de cada liga (código ISO numérico de Natural Earth) y encuadre. */
const COUNTRY: Record<string, { id: string; bbox: [number, number, number, number] }> = {
  'esp.1': { id: '724', bbox: [-9.6, 35.7, 4.0, 44.0] },
  'esp.copa_del_rey': { id: '724', bbox: [-9.6, 35.7, 4.0, 44.0] },
  'esp.super_cup': { id: '724', bbox: [-9.6, 35.7, 4.0, 44.0] },
  'eng.1': { id: '826', bbox: [-5.9, 50.0, 2.0, 55.4] },
  'ita.1': { id: '380', bbox: [6.5, 36.6, 18.6, 47.1] },
  'ger.1': { id: '276', bbox: [5.8, 47.2, 15.1, 55.0] },
  'fra.1': { id: '250', bbox: [-5.0, 42.3, 8.3, 51.2] },
};

const TITLE: Record<string, string> = {
  nfl: 'la NFL',
  'esp.1': 'LaLiga',
  'eng.1': 'la Premier League',
  'ita.1': 'la Serie A',
  'ger.1': 'la Bundesliga',
  'fra.1': 'la Ligue 1',
  'uefa.champions': 'la Champions League',
  'uefa.europa': 'la Europa League',
  'uefa.europa.conf': 'la Conference League',
  'esp.copa_del_rey': 'la Copa del Rey',
  'esp.super_cup': 'la Supercopa',
};

function Follow({ sport, team }: { sport: Sport; team: Team }) {
  const { favTeams, toggleFavTeam } = useStore();
  const key = favKey(sport, team);
  const on = favTeams.includes(key);
  return (
    <button type="button" className="follow-btn" aria-pressed={on} onClick={() => toggleFavTeam(key)}>
      <IconStar filled={on} />
      {on ? 'Siguiendo' : 'Seguir'}
    </button>
  );
}

export function MapPage({ sport, comp }: { sport: Sport; comp?: string }) {
  const compId = sport === 'nfl' ? 'nfl' : (comp ?? 'esp.1');
  const c = compById(compId);
  const isCup = c?.kind === 'cup';
  const st = useStandings(compId);
  const { matches } = useStore();

  const { teams, groups, missing } = useMemo(() => {
    const out: MapTeam[] = [];
    const missing: string[] = [];
    if (sport === 'nfl' && st.data?.kind === 'nfl') {
      for (const r of st.data.rows) {
        const g = NFL_GEO[r.team.short];
        if (!g) {
          missing.push(r.team.name);
          continue;
        }
        const o = st.data.odds?.get(r.id);
        out.push({
          id: r.id,
          team: r.team,
          at: g.at,
          city: g.city,
          group: `${r.conf} ${r.division ?? ''}`.trim(),
          line: `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}, ${r.conf} ${r.division ?? ''}${r.seed && r.seed <= 7 ? `, cabeza de serie ${r.seed}` : ''}`,
          odds: o ? [
            { label: 'Playoffs', p: o.playoff },
            { label: 'División', p: o.division },
            { label: 'Ronda libre', p: o.bye },
          ] : undefined,
        });
      }
      return { teams: out, groups: [...new Set(out.map((t) => t.group!))].sort(), missing };
    }
    if (st.data?.kind === 'league') {
      const { rows, odds, zones, comp: cc } = st.data;
      const isUcl = cc.kind === 'ucl';
      for (const r of rows) {
        const g = soccerGeo(r.team.name);
        if (!g) {
          missing.push(r.team.name);
          continue;
        }
        const z = zones.find((z) => r.rank >= z.from && r.rank <= z.to);
        const o = odds?.get(r.id);
        out.push({
          id: r.id,
          team: r.team,
          at: g.at,
          city: g.city,
          group: z?.label ?? 'Resto',
          line: `${r.rank}.º con ${r.pts} puntos en ${r.gp} partidos`,
          odds: o
            ? isUcl
              ? [
                  { label: 'Top 8', p: o.top },
                  { label: 'Top 24', p: o.top + o.second },
                ]
              : [
                  { label: 'Campeón', p: o.first },
                  { label: zones.find((z) => z.tone === 'top')?.label ?? 'Europa', p: o.top },
                  { label: zones.find((z) => z.tone === 'bottom')?.label ?? 'Descenso', p: o.bottom },
                ]
            : undefined,
        });
      }
      const order = [...zones.map((z) => z.label), 'Resto'];
      return { teams: out, groups: order.filter((g) => out.some((t) => t.group === g)), missing };
    }
    if (isCup) {
      const seen = new Map<string, Team>();
      for (const m of matches.filter((m) => m.comp === compId)) for (const t of [m.home, m.away]) seen.set(t.name, t);
      for (const t of seen.values()) {
        const g = soccerGeo(t.name);
        if (!g) {
          missing.push(t.name);
          continue;
        }
        out.push({ id: t.name, team: t, at: g.at, city: g.city, line: c?.name });
      }
    }
    return { teams: out, groups: [] as string[], missing };
  }, [st.data, sport, matches, compId, isCup, c]);

  const scope = sport === 'nfl' ? 'usa' : 'europe';
  const country = COUNTRY[compId];

  return (
    <main id="contenido" className="map-page" data-testid="map-page" data-sport={sport}>
      <SubNav route={{ name: 'map', sport, comp: compId }} />
      <div className="st-wrap page-enter" key={compId}>
        <header className="st-head" style={{ ['--accent' as string]: c?.accent ?? '#ffb000' }}>
          <CompLogo id={compId} size={54} />
          <div>
            <h1>Mapa de {TITLE[compId] ?? c?.name}</h1>
            <p>
              {teams.length} equipos en su ciudad.
              {missing.length ? ` Sin ubicación: ${missing.join(', ')}.` : ''}
            </p>
          </div>
        </header>
        {!isCup && st.status === 'loading' ? (
          <div className="tuning">
            <div className="tuning-screen" aria-hidden="true" />
            <p>Buscando a los equipos…</p>
          </div>
        ) : teams.length === 0 ? (
          <div className="panel">
            <h2>Mapa no disponible</h2>
            <p>Hace falta la clasificación en tiempo real para colocar a los equipos. Comprueba la conexión o activa los datos en vivo en Catálogo → Ajustes.</p>
          </div>
        ) : (
          <Suspense fallback={<div className="map-loading" aria-hidden="true" />}>
            <TeamMap
              sport={sport}
              scope={scope}
              highlight={country ? [country.id] : undefined}
              bbox={country?.bbox}
              teams={teams}
              groups={groups}
              renderDetail={(t) => {
                const look = teamLook(sport, t.team);
                return (
                  <div style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow }} className="map-card-inner">
                    <div className="map-card-head">
                      <TeamLogo team={t.team} sport={sport} size={64} />
                      <div>
                        <strong>{t.team.name}</strong>
                        <span>{t.city}</span>
                      </div>
                    </div>
                    {t.line && <p className="map-line">{t.line}</p>}
                    {t.odds && (
                      <ul className="map-odds">
                        {t.odds.map((o) => (
                          <li key={o.label}>
                            <span>{o.label}</span>
                            <span className="map-odds-bar" aria-hidden="true">
                              <span style={{ width: `${Math.max(2, o.p * 100)}%` }} />
                            </span>
                            <strong className="num">{pct(o.p)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="map-actions">
                      <Follow sport={sport} team={t.team} />
                      <a className="ghost" href={hrefFor({ name: 'home', sport, comp: sport === 'futbol' ? compId : undefined })}>
                        Ver partidos
                      </a>
                    </div>
                  </div>
                );
              }}
            />
          </Suspense>
        )}
      </div>
    </main>
  );
}
