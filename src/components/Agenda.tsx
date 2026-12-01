import { useState } from 'react';
import { sections } from '../lib/agenda';
import { fmtDay, fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { matchVars } from '../lib/teamLook';
import { DemoBadge, scoreText, StatusBadge, TeamLogo } from './bits';
import { IconStar } from './icons';
import { compOf } from '../data/competitions';
import { CompBadge } from './SubNav';

interface Props {
  sport: Sport;
  comp?: string;
  matches: Match[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onOpen: (m: Match, el: HTMLElement | null) => void;
}

export function Agenda({ sport, comp, matches, favorites, onToggleFavorite, onOpen }: Props) {
  const [onlyFav, setOnlyFav] = useState(false);
  const source = onlyFav ? matches.filter((m) => favorites.includes(m.id)) : matches;
  const { live, today, upcoming, results } = sections(source, sport, { comp });
  const groups: [string, string, Match[], string][] = [
    ['live', 'En directo', live, 'Ahora mismo no hay nada en directo.'],
    ['today', 'Hoy', today, 'No quedan partidos hoy.'],
    ['upcoming', 'Próximamente', upcoming, 'No hay partidos en los próximos días.'],
    ['results', 'Resultados', results, 'No hay resultados recientes.'],
  ];
  return (
    <section className="section" aria-labelledby="agenda-titulo">
      <div className="section-head">
        <h2 id="agenda-titulo">Agenda</h2>
        <div className="agenda-filter">
          <button type="button" className="chip" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)}>
            <IconStar filled={onlyFav} />
            Favoritos
          </button>
        </div>
      </div>
      <div className="agenda">
        {groups.map(([key, title, list, empty]) => (
          <div className="agenda-group" key={key} data-testid={`agenda-${key}`}>
            <h3>
              {title}
              <span className="count num">{list.length}</span>
            </h3>
            {list.length === 0 ? (
              <p className="agenda-empty">{onlyFav ? 'Ningún favorito en esta sección.' : empty}</p>
            ) : (
              <ul className="agenda-list">
                {list.map((m) => {
                  const fav = favorites.includes(m.id);
                  const score = scoreText(m);
                  return (
                    <li className="agenda-item" key={m.id} data-comp-kind={compOf(m)?.kind} style={{ ...matchVars(m.sport, m.home, m.away), ['--comp' as string]: compOf(m)?.accent ?? 'var(--amber)' }}>
                      <button type="button" className="agenda-open" data-focus-key={`agenda-${m.id}`} data-vt-key={`agenda-${m.id}`} onClick={(e) => onOpen(m, e.currentTarget)}>
                        <span className="agenda-time num">
                          {fmtTime(m.start)}
                          <small>{key === 'live' || key === 'today' ? 'Madrid' : fmtDay(m.start)}</small>
                        </span>
                        <span className="agenda-logos" aria-hidden="true">
                          <TeamLogo team={m.home} sport={m.sport} size={34} />
                          <TeamLogo team={m.away} sport={m.sport} size={34} />
                        </span>
                        <span className="agenda-teams">
                          <strong>
                            {m.home.name} – {m.away.name}
                          </strong>
                          <span>
                            <CompBadge match={m} full size={16} />
                            {m.venue ? `, ${m.venue}` : ''}. {m.sources.length} {m.sources.length === 1 ? 'fuente' : 'fuentes'}
                          </span>
                        </span>
                        <span className="agenda-side">
                          {score && <span className="score num">{score}</span>}
                          {m.status !== 'scheduled' && <StatusBadge match={m} />}
                          <DemoBadge show={m.demo} />
                        </span>
                      </button>
                      <button type="button" className="fav-btn" aria-pressed={fav} aria-label={fav ? `Quitar ${m.home.short}–${m.away.short} de favoritos` : `Añadir ${m.home.short}–${m.away.short} a favoritos`} onClick={() => onToggleFavorite(m.id)}>
                        <IconStar filled={fav} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
