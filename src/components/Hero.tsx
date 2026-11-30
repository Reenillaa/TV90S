import { useRef } from 'react';
import { fmtLong, fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { BallStage } from './ball/BallStage';
import { DemoBadge, nick, StatusBadge, TeamBadge } from './bits';
import { IconPlay } from './icons';

export function Hero({ match, sport, reduced, onOpen }: { match: Match | null; sport: Sport; reduced: boolean; onOpen: (m: Match) => void }) {
  const heroRef = useRef<HTMLElement>(null);
  return (
    <section className="hero" ref={heroRef} aria-labelledby="destacado-titulo">
      <div className="hero-beams" aria-hidden="true" />
      <div className="hero-grid">
        <div className="board">
          {match ? (
            <>
              <div className="board-meta">
                <StatusBadge match={match} />
                <span id="destacado-titulo">{match.competition}</span>
                <DemoBadge show={match.demo} />
              </div>
              <div className="board-panel">
                {(['home', 'away'] as const).map((side) => {
                  const team = match[side];
                  const score = match.score?.[side];
                  return (
                    <div className="board-row" key={side}>
                      <TeamBadge short={team.short} sport={match.sport} size={44} />
                      <div className="board-name">
                        {nick(team.name, match.sport)}
                        <small>{side === 'home' ? `${team.name}, local` : `${team.name}, visitante`}</small>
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
              </div>
              <div className="board-foot">
                <button className="cta" type="button" onClick={() => onOpen(match)} data-testid="hero-cta" data-focus-key="hero">
                  <IconPlay />
                  Ver partido
                </button>
                <span className="when num">
                  {match.status === 'live' && match.clock ? `${match.clock}. ` : ''}
                  {fmtLong(match.start)} h, hora de Madrid. {match.sources.length} {match.sources.length === 1 ? 'fuente' : 'fuentes'}
                </span>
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
