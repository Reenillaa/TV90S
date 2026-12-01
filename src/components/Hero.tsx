import { useRef, type PointerEvent } from 'react';
import { matchVars, teamLook } from '../lib/teamLook';
import { hasFav } from '../lib/agenda';
import { useStore } from '../lib/store';
import { fmtLong, fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { BallStage } from './ball/BallStage';
import { CompBadge } from './SubNav';
import { countdown, DemoBadge, nick, ProgressBar, RollNumber, sourceSummary, StatusBadge, TeamLogo } from './bits';
import { IconEmbed, IconExternal, IconPlay, IconSignal } from './icons';

export function Hero({ match, sport, reduced, onOpen }: { match: Match | null; sport: Sport; reduced: boolean; onOpen: (m: Match) => void }) {
  const heroRef = useRef<HTMLElement>(null);
  const { favTeams } = useStore();
  const vars = match ? matchVars(match.sport, match.home, match.away) : {};
  const summary = match ? sourceSummary(match) : null;
  const until = match && match.status === 'scheduled' ? countdown(match.start) : null;
  // Foco de luz sobre el marcador que sigue al puntero (solo ratón; sin re-render).
  const spot = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
  };
  return (
    <section className="hero" ref={heroRef} aria-labelledby="destacado-titulo" style={vars} data-has-match={!!match}>
      <div className="hero-beams" aria-hidden="true" />
      {/* Barrido de «cambio de canal» al sintonizar y al cambiar de deporte */}
      <div className="channel-sweep" key={sport} aria-hidden="true" />
      <div className="hero-grid">
        <div className="board" key={match?.id ?? 'vacio'}>
          {match ? (
            <>
              <div className="board-meta">
                <StatusBadge match={match} />
                <span id="destacado-titulo">
                  <CompBadge match={match} full size={20} />
                </span>
                {match.venue && <span className="venue">{match.venue}</span>}
                {hasFav(match, favTeams) && <span className="badge fav-badge">Equipo que sigues</span>}
                <DemoBadge show={match.demo} />
              </div>
              <div className="board-panel" onPointerMove={spot}>
                {(['home', 'away'] as const).map((side, i) => {
                  const team = match[side];
                  const look = teamLook(match.sport, team);
                  const score = match.score?.[side];
                  const leading = match.score && match.status !== 'scheduled' && match.score[side] > match.score[side === 'home' ? 'away' : 'home'];
                  return (
                    <div className="board-row" key={side} data-side={side} data-leading={leading || undefined} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.c2, ['--glow' as string]: look.glow, ['--i' as string]: i }}>
                      <TeamLogo team={team} sport={match.sport} size={58} />
                      <div className="board-name">
                        {nick(team.name, match.sport)}
                        <small>
                          {team.name}
                          {look.city && team.name.indexOf(look.city) === -1 ? `, ${look.city}` : ''}. {side === 'home' ? 'Local' : 'Visitante'}
                        </small>
                      </div>
                      {match.status === 'scheduled' ? (
                        side === 'home' ? <div className="board-score is-time num">{fmtTime(match.start)}</div> : <div className="board-score is-time" aria-hidden="true" />
                      ) : (
                        <div className="board-score num">{score === undefined ? '–' : <RollNumber value={score} delay={380 + i * 140} />}</div>
                      )}
                    </div>
                  );
                })}
                {match.status !== 'scheduled' ? (
                  <ProgressBar match={match} />
                ) : (
                  until && (
                    <div className="board-countdown num" data-testid="countdown">
                      {until}
                    </div>
                  )
                )}
              </div>
              <div className="board-foot">
                <button className="cta" type="button" onClick={() => onOpen(match)} data-testid="hero-cta" data-focus-key="hero">
                  <IconPlay />
                  Ver partido
                </button>
                <div className="board-facts">
                  <span className="when num">
                    {fmtLong(match.start)} h <span className="muted">hora de Madrid</span>
                  </span>
                  {summary && (
                    <span className="source-chips" aria-label={`${match.sources.length} fuentes`}>
                      {summary.kinds.video > 0 && (
                        <span className="chip-mini">
                          <IconSignal /> {summary.kinds.video} directo
                        </span>
                      )}
                      {summary.kinds.embed > 0 && (
                        <span className="chip-mini">
                          <IconEmbed /> {summary.kinds.embed} embed
                        </span>
                      )}
                      {summary.kinds.external > 0 && (
                        <span className="chip-mini">
                          <IconExternal /> {summary.kinds.external} {summary.kinds.external === 1 ? 'externa' : 'externas'}
                        </span>
                      )}
                      {summary.langText && <span className="chip-mini plain">{summary.langText}</span>}
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="board-panel">
              <p className="display" style={{ fontSize: '2.4rem', margin: 0 }}>
                Sin partidos de {sport === 'nfl' ? 'NFL' : 'fútbol'}
              </p>
              <p style={{ color: 'var(--ink-2)' }}>Añade uno desde el catálogo o importa un JSON.</p>
            </div>
          )}
        </div>
        <BallStage sport={sport} reduced={reduced} heroRef={heroRef} />
      </div>
    </section>
  );
}
