import { useMemo, useState } from 'react';
import { nick, TeamLogo } from '../components/bits';
import { IconStar } from '../components/icons';
import { CompLogo, SubNav } from '../components/SubNav';
import { compById } from '../data/competitions';
import { favKey } from '../lib/agenda';
import { pct } from '../lib/live/odds';
import { useStandings, type LeagueStandings, type NflStandings, type Row } from '../lib/live/standings';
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
          const look = teamLook('futbol', r.team);
          return (
            <div
              className="st-row"
              role="row"
              key={r.id}
              data-zone={z?.tone}
              data-fav={favTeams.includes(favKey('futbol', r.team)) || undefined}
              style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: Math.min(i, 20) }}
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
    <main id="contenido" className="standings-page" data-testid="standings-page">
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
