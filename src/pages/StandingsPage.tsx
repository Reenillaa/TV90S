import { Fragment, useMemo, useState } from 'react';
import { nick, TeamLogo } from '../components/bits';
import { IconStar } from '../components/icons';
import { CompLogo, SubNav } from '../components/SubNav';
import { compById } from '../data/competitions';
import { favKey } from '../lib/agenda';
import { pct } from '../lib/live/odds';
import { useStandings, type LeagueStandings, type NflStandings, type Row } from '../lib/live/standings';
import { leagueScenarios, nflLeft, nflScenarios, type Scenario } from '../lib/live/scenarios';
import { useStore } from '../lib/store';
import { teamLook } from '../lib/teamLook';
import { fmtDay, fmtTime } from '../lib/time';
import type { Match, Sport, Team } from '../lib/types';

/* ------------------------------------------------------------------ */

function Follow({ sport, team }: { sport: Sport; team: Team }) {
  const { favTeams, toggleFavTeam } = useStore();
  const key = favKey(sport, team);
  const on = favTeams.includes(key);
  return (
    <button type="button" className="follow" aria-pressed={on} onClick={() => toggleFavTeam(key)} aria-label={on ? `Dejar de seguir a ${team.name}` : `Seguir a ${team.name}`} title={on ? 'Siguiendo' : 'Seguir'}>
      <IconStar filled={on} />
    </button>
  );
}

/** Barra de probabilidad con el color del equipo; crece al aparecer. */
function Odds({ p, team, sport, strong, compact, label }: { p: number; team: Team; sport: Sport; strong?: boolean; compact?: boolean; label: string }) {
  const look = teamLook(sport, team);
  if (compact)
    return (
      <span className="odds-compact num" title={`${label}: ${pct(p)}`} data-high={p > 0.5 || undefined}>
        {pct(p)}
        <span className="sr-only"> {label}</span>
      </span>
    );
  return (
    <span className="odds" data-strong={strong || undefined} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow }} title={`${label}: ${pct(p)}`}>
      <span className="odds-track" aria-hidden="true">
        <span className="odds-fill" style={{ width: `${Math.max(1.5, p * 100)}%` }} />
      </span>
      <span className="odds-num num">{pct(p)}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

const STATE_ORDER: Record<Scenario['state'], number> = { help: 0, own: 1, clinched: 2, long: 3, eliminated: 4 };

/** Tarjetas de «¿Qué necesita?»: lo que tiene que pasar para que cada uno se clasifique. */
function Scenarios({ sport, rows, scenarios, title, sub, left }: { sport: Sport; rows: Row[]; scenarios: Map<string, Scenario>; title: string; sub: string; left?: (r: Row) => number }) {
  const { favTeams } = useStore();
  const [filter, setFilter] = useState<'pelea' | 'mios' | 'todos'>('pelea');
  const [open, setOpen] = useState<string | null>(null);
  const isFav = (r: Row) => favTeams.includes(favKey(sport, r.team));
  const list = rows
    .map((r) => ({ r, sc: scenarios.get(r.id) }))
    .filter((x): x is { r: Row; sc: Scenario } => !!x.sc)
    .filter(({ r, sc }) => (filter === 'mios' ? isFav(r) : filter === 'pelea' ? sc.state === 'own' || sc.state === 'help' || isFav(r) : true))
    .sort((a, b) => Number(isFav(b.r)) - Number(isFav(a.r)) || (filter === 'todos' ? 0 : STATE_ORDER[a.sc.state] - STATE_ORDER[b.sc.state]));
  return (
    <section className="scenarios" aria-labelledby="escenarios-titulo" data-testid="scenarios">
      <div className="scn-head">
        <div>
          <h2 id="escenarios-titulo">{title}</h2>
          <p>{sub}</p>
        </div>
        <div className="scn-filter" role="group" aria-label="Qué equipos ver">
          {(
            [
              ['pelea', 'En la pelea'],
              ['mios', 'Mis equipos'],
              ['todos', 'Todos'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k === 'mios' && <IconStar filled={filter === k} />}
              {label}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <p className="agenda-empty">{filter === 'mios' ? 'Sigue a algún equipo con la estrella para verlo aquí.' : 'Nadie en esta lista.'}</p>
      ) : (
        <ul className="scn-grid">
          {list.map(({ r, sc }, i) => {
            const look = teamLook(sport, r.team);
            const expanded = open === r.id;
            return (
              <li
                key={r.id}
                className="scn-card"
                data-state={sc.state}
                data-fav={isFav(r) || undefined}
                style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: Math.min(i, 14) }}
              >
                <button type="button" className="scn-top" onClick={() => setOpen(expanded ? null : r.id)} aria-expanded={expanded}>
                  <TeamLogo team={r.team} sport={sport} size={40} />
                  <span className="scn-name">
                    <strong>{sport === 'nfl' ? nick(r.team.name, 'nfl') : r.team.name}</strong>
                    <span className="num">{sport === 'nfl' ? `${record(r)}, quedan ${left ? left(r) : 0}` : `${r.rank}.º, ${r.pts} pts`}</span>
                  </span>
                  <span className="scn-tag" data-state={sc.state}>
                    {sc.tag}
                  </span>
                </button>
                <ul className="scn-lines" data-open={expanded || undefined}>
                  {sc.lines.map((l, k) => (
                    <li key={k}>{l}</li>
                  ))}
                </ul>
                {sc.lines.length > 1 && (
                  <button type="button" className="linkish scn-more" onClick={() => setOpen(expanded ? null : r.id)}>
                    {expanded ? 'Menos' : 'Ver todo'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const record = (r: Row) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/* ------------------------------------------------------------------ */
/* NFL                                                                 */
/* ------------------------------------------------------------------ */

function NflView({ data }: { data: NflStandings }) {
  const { favTeams } = useStore();
  const [conf, setConf] = useState<'AFC' | 'NFC'>(() => {
    // Abre la conferencia del primer equipo que sigues.
    const fav = data.rows.find((r) => favTeams.includes(favKey('nfl', r.team)));
    return (fav?.conf as 'AFC' | 'NFC') ?? 'AFC';
  });
  const rows = data.rows.filter((r) => r.conf === conf);
  const odds = data.odds;
  const seeds = rows.filter((r) => r.seed && r.seed <= 7).sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99));
  const hunt = rows
    .filter((r) => !r.seed || r.seed > 7)
    .sort((a, b) => (odds?.get(b.id)?.playoff ?? 0) - (odds?.get(a.id)?.playoff ?? 0) || b.wins - a.wins)
    .slice(0, 4);
  const divisions = [...new Set(rows.map((r) => r.division ?? ''))];
  const scn = useMemo(() => nflScenarios(data), [data]);

  return (
    <>
      <header className="st-head" style={{ ['--accent' as string]: '#013369' }}>
        <CompLogo id="nfl" size={54} />
        <div>
          <h1>Clasificación NFL</h1>
          <p className="num">
            Temporada {data.season}
            {data.week ? `, semana ${data.week}` : ''}. {data.odds ? `Probabilidades con 10.000 simulaciones de los ${data.remainingGames} partidos que quedan.` : 'Playoffs en curso.'}
          </p>
        </div>
        <div className="conf-switch" role="tablist" aria-label="Conferencia" data-conf={conf}>
          <span className="conf-thumb" aria-hidden="true" />
          {(['AFC', 'NFC'] as const).map((c) => (
            <button key={c} type="button" role="tab" aria-selected={conf === c} onClick={() => setConf(c)}>
              {c}
            </button>
          ))}
        </div>
      </header>

      <section className="picture" key={conf} aria-labelledby="cuadro-titulo">
        <h2 id="cuadro-titulo">Cuadro de playoffs {conf}</h2>
        <ol className="ladder">
          {seeds.map((r, i) => {
            const o = odds?.get(r.id);
            const look = teamLook('nfl', r.team);
            return (
              <li key={r.id} className="seed-card" data-seed={r.seed} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: i }}>
                <span className="seed num">{r.seed}</span>
                <TeamLogo team={r.team} sport="nfl" size={44} />
                <span className="seed-team">
                  <strong>{nick(r.team.name, 'nfl')}</strong>
                  <span className="num">
                    {record(r)}
                    {r.seed === 1 ? ', ronda libre' : r.seed && r.seed <= 4 ? ', líder de división' : ', comodín'}
                  </span>
                </span>
                {o && <Odds p={o.playoff} team={r.team} sport="nfl" strong label="Probabilidad de playoffs" />}
                <Follow sport="nfl" team={r.team} />
              </li>
            );
          })}
        </ol>
        {hunt.length > 0 && (
          <>
            <h3>En la pelea</h3>
            <ul className="hunt">
              {hunt.map((r) => {
                const o = odds?.get(r.id);
                return (
                  <li key={r.id}>
                    <TeamLogo team={r.team} sport="nfl" size={32} />
                    <span>
                      <strong>{r.team.short}</strong> <span className="num">{record(r)}</span>
                    </span>
                    {o && <Odds p={o.playoff} team={r.team} sport="nfl" label="Probabilidad de playoffs" />}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {odds && (
        <Scenarios
          key={`s-${conf}`}
          sport="nfl"
          rows={rows}
          left={(r) => nflLeft(data, r)}
          scenarios={scn}
          title={`¿Qué necesita cada uno? (${conf})`}
          sub="Lo que tiene que pasar para entrar en playoffs: cuentas seguras con lo que queda y lo que sale en las simulaciones."
        />
      )}

      <section className="divisions" key={`d-${conf}`}>
        {divisions.map((d) => (
          <div className="division" key={d}>
            <h3>
              {conf} {d}
            </h3>
            <div className="st-table" role="table" aria-label={`${conf} ${d}`}>
              <div className="st-row st-header" role="row">
                <span role="columnheader">Equipo</span>
                <span role="columnheader">V-D</span>
                <span role="columnheader" className="hide-s">
                  Dif.
                </span>
                <span role="columnheader" className="hide-s">
                  Racha
                </span>
                <span role="columnheader">Playoffs</span>
                <span role="columnheader" className="hide-s">
                  División
                </span>
                <span role="columnheader" className="hide-m">
                  Ronda libre
                </span>
              </div>
              {rows
                .filter((r) => r.division === d)
                .sort((a, b) => b.wins - a.wins || b.pd - a.pd)
                .map((r) => {
                  const o = odds?.get(r.id);
                  const look = teamLook('nfl', r.team);
                  return (
                    <div className="st-row" role="row" key={r.id} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow }} data-fav={favTeams.includes(favKey('nfl', r.team)) || undefined}>
                      <span role="cell" className="st-team">
                        <TeamLogo team={r.team} sport="nfl" size={30} />
                        <span className="st-name" title={r.team.name}>
                          {nick(r.team.name, 'nfl')}
                          {r.seed && r.seed <= 7 && <em className="seed-chip num">{r.seed}</em>}
                        </span>
                        <Follow sport="nfl" team={r.team} />
                      </span>
                      <span role="cell" className="num strong">
                        {record(r)}
                      </span>
                      <span role="cell" className="num hide-s">
                        {signed(r.pd)}
                      </span>
                      <span role="cell" className="num hide-s">
                        {r.streak ?? ''}
                      </span>
                      <span role="cell">{o ? <Odds p={o.playoff} team={r.team} sport="nfl" strong label="Playoffs" /> : '–'}</span>
                      <span role="cell" className="hide-s">
                        {o ? <Odds p={o.division} team={r.team} sport="nfl" compact label="División" /> : '–'}
                      </span>
                      <span role="cell" className="hide-m">
                        {o ? <Odds p={o.bye} team={r.team} sport="nfl" compact label="Ronda libre" /> : '–'}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Ligas y fase liga europea                                           */
/* ------------------------------------------------------------------ */

function LeagueView({ data }: { data: LeagueStandings }) {
  const { favTeams } = useStore();
  const { comp, rows, odds, zones } = data;
  const zoneOf = (rank: number) => zones.find((z) => rank >= z.from && rank <= z.to);
  const topZone = zones.find((z) => z.tone === 'top');
  const bottomZone = zones.find((z) => z.tone === 'bottom');
  const isUcl = comp.kind === 'ucl';
  const leaderPts = Math.max(1, ...rows.map((r) => r.pts));
  const scn = useMemo(() => leagueScenarios(data), [data]);
  // Tarjetas de «carrera»: arriba y abajo de la tabla.
  const race = (pick: (id: string) => number, n: number) =>
    odds
      ? [...rows]
          .map((r) => ({ r, p: pick(r.id) }))
          .filter((x) => x.p >= 0.005)
          .sort((a, b) => b.p - a.p)
          .slice(0, n)
      : [];
  const titleRace = race((id) => (isUcl ? (odds?.get(id)?.top ?? 0) : (odds?.get(id)?.first ?? 0)), 4);
  const bottomRace = isUcl
    ? race((id) => {
        const o = odds?.get(id);
        if (!o) return 0;
        const t24 = o.top + o.second;
        return t24 > 0.05 && t24 < 0.95 ? 1 - Math.abs(t24 - 0.5) : 0;
      }, 4).map((x) => ({ r: x.r, p: (odds?.get(x.r.id)?.top ?? 0) + (odds?.get(x.r.id)?.second ?? 0) }))
    : race((id) => odds?.get(id)?.bottom ?? 0, 4);
  return (
    <>
      <header className="st-head" style={{ ['--accent' as string]: comp.accent }}>
        <CompLogo id={comp.id} size={54} />
        <div>
          <h1>{comp.name}</h1>
          <p>
            {isUcl ? 'Fase liga: 36 equipos, 8 partidos cada uno.' : `${rows.length} equipos, ${data.totalGames} jornadas.`} Probabilidades con 10.000 simulaciones según el rendimiento actual.
          </p>
        </div>
      </header>
      {(titleRace.length > 0 || bottomRace.length > 0) && (
        <div className="races">
          {[
            [isUcl ? 'Directos a octavos' : 'Carrera por el título', isUcl ? 'Probabilidad de acabar entre los 8 primeros' : 'Probabilidad de ser campeón', titleRace, 'top'] as const,
            [isUcl ? 'En el alambre' : 'Lucha por la permanencia', isUcl ? 'Probabilidad de entrar en el top 24' : 'Probabilidad de descender', bottomRace, 'bottom'] as const,
          ].map(([title, sub, list, tone]) =>
            list.length ? (
              <section className="race" data-tone={tone} key={title}>
                <h2>{title}</h2>
                <p>{sub}</p>
                <ol>
                  {list.map(({ r, p }, i) => {
                    const look = teamLook('futbol', r.team);
                    return (
                      <li key={r.id} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: i }}>
                        <TeamLogo team={r.team} sport="futbol" size={40} />
                        <span className="race-team">
                          <strong>{r.team.name}</strong>
                          <span className="num">
                            {r.rank}.º, {r.pts} pts
                          </span>
                        </span>
                        <span className="race-bar" aria-hidden="true">
                          <span style={{ width: `${Math.max(2, p * 100)}%` }} />
                        </span>
                        <span className="race-pct num">{pct(p)}</span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ) : null,
          )}
        </div>
      )}
      {odds && (
        <Scenarios
          sport="futbol"
          rows={rows}
          scenarios={scn}
          title="¿Qué necesita cada uno?"
          sub={`Puntos que suelen bastar para el título, ${isUcl ? 'el top 8 y el top 24' : 'Europa o la permanencia'}, según lo que queda y las simulaciones.`}
        />
      )}
      <ul className="zones-legend">
        {zones.map((z) => (
          <li key={z.label} data-tone={z.tone}>
            <span aria-hidden="true" />
            {z.label}
            <span className="num muted">
              {z.from === z.to ? z.from : `${z.from}–${z.to}`}
            </span>
          </li>
        ))}
      </ul>
      <div className="st-table league" role="table" aria-label={`Clasificación de ${comp.name}`} data-testid="league-table">
        <div className="st-row st-header" role="row">
          <span role="columnheader">#</span>
          <span role="columnheader">Equipo</span>
          <span role="columnheader">PJ</span>
          <span role="columnheader" className="hide-s">
            G
          </span>
          <span role="columnheader" className="hide-s">
            E
          </span>
          <span role="columnheader" className="hide-s">
            P
          </span>
          <span role="columnheader">DG</span>
          <span role="columnheader">Pts</span>
          <span role="columnheader">{isUcl ? 'Top 8' : 'Campeón'}</span>
          <span role="columnheader" className="hide-s">
            {isUcl ? 'Top 24' : (topZone?.label ?? 'Europa')}
          </span>
          <span role="columnheader" className="hide-m">
            {isUcl ? 'Fuera' : (bottomZone?.label ?? 'Descenso')}
          </span>
        </div>
        {rows.map((r, i) => {
          const o = odds?.get(r.id);
          const z = zoneOf(r.rank);
          const prevZone = i > 0 ? zoneOf(rows[i - 1].rank) : undefined;
          const look = teamLook('futbol', r.team);
          return (
            <Fragment key={r.id}>
              {z && z !== prevZone && (
                <div className="zone-divider" data-tone={z.tone} role="presentation">
                  {z.label}
                </div>
              )}
              {!z && prevZone && (
                <div className="zone-divider" role="presentation">
                  Zona media
                </div>
              )}
            <div
              className="st-row"
              role="row"
              key={r.id}
              data-zone={z?.tone}
              data-fav={favTeams.includes(favKey('futbol', r.team)) || undefined}
              style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: Math.min(i, 20), ['--pts' as string]: r.pts / leaderPts }}
              data-podium={r.rank <= 3 ? r.rank : undefined}
            >
              <span role="cell" className="pos num">
                {r.rank}
              </span>
              <span role="cell" className="st-team">
                <TeamLogo team={r.team} sport="futbol" size={28} />
                <span className="st-name">{r.team.name}</span>
                <Follow sport="futbol" team={r.team} />
              </span>
              <span role="cell" className="num">
                {r.gp}
              </span>
              <span role="cell" className="num hide-s">
                {r.wins}
              </span>
              <span role="cell" className="num hide-s">
                {r.ties}
              </span>
              <span role="cell" className="num hide-s">
                {r.losses}
              </span>
              <span role="cell" className="num">
                {signed(r.pd)}
              </span>
              <span role="cell" className="num strong">
                {r.pts}
              </span>
              <span role="cell">{o ? <Odds p={isUcl ? o.top : o.first} team={r.team} sport="futbol" strong label={isUcl ? 'Top 8' : 'Campeón'} /> : '–'}</span>
              <span role="cell" className="hide-s">
                {o ? <Odds p={isUcl ? o.top + o.second : o.top} team={r.team} sport="futbol" label={topZone?.label ?? 'Europa'} /> : '–'}
              </span>
              <span role="cell" className="hide-m">
                {o ? <Odds p={o.bottom} team={r.team} sport="futbol" label={bottomZone?.label ?? 'Descenso'} /> : '–'}
              </span>
            </div>
            </Fragment>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Copas: partidos por ronda                                           */
/* ------------------------------------------------------------------ */

function CupView({ compId, onOpen }: { compId: string; onOpen: (m: Match) => void }) {
  const { matches } = useStore();
  const comp = compById(compId)!;
  const list = matches.filter((m) => m.comp === compId).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const rounds = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of list) map.set(m.round ?? 'Partidos', [...(map.get(m.round ?? 'Partidos') ?? []), m]);
    return [...map.entries()];
  }, [list]);
  return (
    <>
      <header className="st-head" style={{ ['--accent' as string]: comp.accent }}>
        <CompLogo id={comp.id} size={54} />
        <div>
          <h1>{comp.name}</h1>
          <p>Eliminatorias: partidos de la ronda actual y la siguiente.</p>
        </div>
      </header>
      {rounds.length === 0 ? (
        <p className="agenda-empty">No hay partidos de {comp.name} en las próximas fechas.</p>
      ) : (
        rounds.map(([round, ms]) => (
          <section className="cup-round" key={round}>
            <h2>{round}</h2>
            <div className="cup-grid">
              {ms.map((m, i) => {
                const winner = m.status === 'final' && m.score ? (m.score.home > m.score.away ? 'home' : m.score.away > m.score.home ? 'away' : null) : null;
                return (
                  <button type="button" className="cup-card" key={m.id} onClick={() => onOpen(m)} style={{ ['--i' as string]: Math.min(i, 12) }}>
                    {(['home', 'away'] as const).map((side) => (
                      <span className="cup-team" key={side} data-winner={winner === side || undefined} data-loser={winner && winner !== side ? true : undefined}>
                        <TeamLogo team={m[side]} sport="futbol" size={26} />
                        <span className="st-name">{m[side].name}</span>
                        <span className="num strong">{m.score ? m.score[side] : ''}</span>
                      </span>
                    ))}
                    <span className="cup-when num">
                      {m.status === 'live' ? (m.clock ?? 'En juego') : m.status === 'final' ? (m.clock ?? 'Final') : `${fmtDay(m.start)}, ${fmtTime(m.start)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

export function StandingsPage({ sport, comp, onOpen }: { sport: Sport; comp?: string; onOpen: (m: Match) => void }) {
  const compId = sport === 'nfl' ? 'nfl' : (comp ?? 'esp.1');
  const c = compById(compId);
  const st = useStandings(compId);
  const { data } = useStore();
  return (
    <main id="contenido" className="standings-page" data-testid="standings-page" data-sport={sport}>
      <SubNav route={{ name: 'standings', sport, comp: compId }} />
      <div className="st-wrap page-enter" key={compId}>
        {c?.kind === 'cup' ? (
          <CupView compId={compId} onOpen={onOpen} />
        ) : st.status === 'loading' ? (
          <div className="tuning">
            <div className="tuning-screen" aria-hidden="true" />
            <p>Calculando la clasificación y las probabilidades…</p>
          </div>
        ) : st.status === 'error' || !st.data ? (
          <div className="panel">
            <h2>Clasificación no disponible</h2>
            <p>
              {data.mode === 'demo'
                ? 'Estás en modo demo. Activa los datos en tiempo real en Catálogo → Ajustes.'
                : 'No se pudo leer la clasificación. Comprueba la conexión y vuelve a intentarlo.'}
            </p>
          </div>
        ) : st.data.kind === 'nfl' ? (
          <NflView data={st.data} />
        ) : (
          <LeagueView data={st.data} />
        )}
        {c?.kind !== 'cup' && <p className="note">
          Probabilidades: estimación propia por simulación, con desempates simplificados. No son cuotas ni predicciones oficiales.
          {st.at ? ` Datos de las ${fmtTime(new Date(st.at).toISOString())}.` : ''}
        </p>}
      </div>
    </main>
  );
}
