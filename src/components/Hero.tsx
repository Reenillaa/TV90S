import { useRef } from 'react';
import { matchVars, teamLook } from '../lib/teamLook';
import { fmtLong, fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { BallStage } from './ball/BallStage';
import { countdown, DemoBadge, nick, ProgressBar, sourceSummary, StatusBadge, TeamLogo } from './bits';
import { IconEmbed, IconExternal, IconPlay, IconSignal } from './icons';

export function Hero({ match, sport, reduced, onOpen }: { match: Match | null; sport: Sport; reduced: boolean; onOpen: (m: Match) => void }) {
  const heroRef = useRef<HTMLElement>(null);
  const vars = match ? matchVars(match.sport, match.home, match.away) : {};
  const summary = match ? sourceSummary(match) : null;
  const until = match && match.status === 'scheduled' ? countdown(match.start) : null;
  return (
    <section className="hero" ref={heroRef} aria-labelledby="destacado-titulo" style={vars} data-has-match={!!match}>
      <div className="hero-beams" aria-hidden="true" />
      <div className="hero-grid">
        <div className="board">
          {match ? (
            <>
              <div className="board-meta">
                <StatusBadge match={match} />
                <span id="destacado-titulo">{match.competition}</span>
                {match.venue && <span className="venue">{match.venue}</span>}
                <DemoBadge show={match.demo} />
              </div>
              <div className="board-panel">
                {(['home', 'away'] as const).map((side) => {
                  const team = match[side];
                  const look = teamLook(match.sport, team);
                  const score = match.score?.[side];
                  const leading = match.score && match.status !== 'scheduled' && match.score[side] > match.score[side === 'home' ? 'away' : 'home'];
                  return (
                    <div className="board-row" key={side} data-side={side} data-leading={leading || undefined} style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.c2, ['--glow' as string]: look.glow }}>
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
                        <div className="board-score num" aria-label={`${score ?? 0} puntos`}>
                          {score ?? '–'}
                        </div>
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
