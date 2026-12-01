import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { fmtDay, fmtTime } from '../lib/time';
import type { Match, Sport } from '../lib/types';
import { matchVars } from '../lib/teamLook';
import type { GalleryMode } from '../lib/agenda';
import { DemoBadge, nick, ProgressBar, RollNumber, StatusBadge, TeamLogo } from './bits';
import { IconLeft, IconRight } from './icons';
import { pickForMatch, useSections } from '../lib/sections';
import { compOf } from '../data/competitions';
import { CompBadge } from './SubNav';

interface Props {
  sport: Sport;
  matches: Match[];
  mode: GalleryMode;
  onMode: (m: GalleryMode) => void;
  selectedId?: string;
  reduced: boolean;
  onSelect: (id: string) => void;
  onOpen: (m: Match, el: HTMLElement | null) => void;
}

function describe(m: Match) {
  const state = m.status === 'live' ? `en directo${m.score ? `, ${m.score.home} a ${m.score.away}` : ''}` : m.status === 'final' ? `final${m.score ? `, ${m.score.home} a ${m.score.away}` : ''}` : `${fmtDay(m.start)} a las ${fmtTime(m.start)}`;
  return `${m.home.name} contra ${m.away.name}. ${m.competition}, ${state}. ${m.sources.length} fuentes.`;
}

const MODES: [GalleryMode, string][] = [
  ['destacados', 'Destacados'],
  ['proximos', 'Próximamente'],
  ['resultados', 'Resultados'],
];

function ModeSwitch({ mode, onMode }: { mode: GalleryMode; onMode: (m: GalleryMode) => void }) {
  return (
    <div className="mode-switch" role="tablist" aria-label="Qué partidos ver" data-mode={mode}>
      <span className="mode-thumb" aria-hidden="true" />
      {MODES.map(([k, label]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => onMode(k)} data-testid={`mode-${k}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function TvGallery({ sport, matches, mode, onMode, selectedId, reduced, onSelect, onOpen }: Props) {
  const { map: secMap } = useSections();
  const trackRef = useRef<HTMLDivElement>(null);
  const tvRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const initialIndex = Math.max(0, matches.findIndex((m) => m.id === selectedId));
  const [active, setActive] = useState(initialIndex);
  const activeRef = useRef(active);
  activeRef.current = active;
  // Destino de un desplazamiento programado (flechas o teclado): evita que la
  // selección parpadee hacia atrás mientras el scroll suave está en marcha.
  const lockRef = useRef<number | null>(null);

  /** Qué tele está de verdad en el centro ahora mismo (sin esperar a que se actualice el estado). */
  const centered = () => {
    const track = trackRef.current;
    if (!track) return activeRef.current;
    const center = track.scrollLeft + track.clientWidth / 2;
    let nearest = activeRef.current;
    let best = Infinity;
    tvRefs.current.forEach((tv, i) => {
      const slot = tv?.parentElement;
      if (!slot) return;
      const d = Math.abs(slot.offsetLeft + slot.offsetWidth / 2 - center);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    return nearest;
  };

  const paint = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let nearest = 0;
    let best = Infinity;
    tvRefs.current.forEach((tv, i) => {
      const slot = tv?.parentElement;
      if (!tv || !slot) return;
      const stride = slot.offsetWidth || 1;
      const d = Math.max(-2.6, Math.min(2.6, (slot.offsetLeft + slot.offsetWidth / 2 - center) / stride));
      tv.style.setProperty('--d', d.toFixed(3));
      tv.style.setProperty('--ad', Math.abs(d).toFixed(3));
      if (Math.abs(d) < best) {
        best = Math.abs(d);
        nearest = i;
      }
    });
    if (lockRef.current !== null) {
      if (nearest !== lockRef.current) return;
      lockRef.current = null;
    }
    if (nearest !== activeRef.current) {
      activeRef.current = nearest;
      setActive(nearest);
    }
  }, []);

  // Al cambiar de deporte o de lista, centrar la selección guardada sin animación.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const i = Math.max(0, matches.findIndex((m) => m.id === selectedId));
    const slot = tvRefs.current[i]?.parentElement;
    if (track && slot) track.scrollLeft = slot.offsetLeft + slot.offsetWidth / 2 - track.clientWidth / 2;
    activeRef.current = i;
    setActive(i);
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sport, matches.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;
    const onScroll = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          paint();
        });
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    const release = () => {
      lockRef.current = null;
    };
    track.addEventListener('pointerdown', release, { passive: true });
    track.addEventListener('wheel', release, { passive: true });
    track.addEventListener('touchstart', release, { passive: true });
    const ro = new ResizeObserver(() => paint());
    ro.observe(track);
    return () => {
      track.removeEventListener('scroll', onScroll);
      track.removeEventListener('pointerdown', release);
      track.removeEventListener('wheel', release);
      track.removeEventListener('touchstart', release);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [paint]);

  useEffect(() => {
    const m = matches[active];
    if (m && m.id !== selectedId) onSelect(m.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const go = (i: number, focus = false) => {
    const idx = Math.max(0, Math.min(matches.length - 1, i));
    const slot = tvRefs.current[idx]?.parentElement;
    const track = trackRef.current;
    if (!slot || !track) return;
    lockRef.current = idx;
    track.scrollTo({ left: slot.offsetLeft + slot.offsetWidth / 2 - track.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
    activeRef.current = idx;
    setActive(idx);
    if (focus) tvRefs.current[idx]?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      go(active + (e.key === 'ArrowRight' ? 1 : -1), true);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      go(e.key === 'Home' ? 0 : matches.length - 1, true);
    }
  };

  const current = matches[active];
  const label = sport === 'nfl' ? 'NFL' : 'fútbol';

  if (matches.length === 0) {
    return (
      <section className="section" aria-labelledby="galeria-titulo">
        <div className="section-head">
          <h2 id="galeria-titulo">Partidos</h2>
          <ModeSwitch mode={mode} onMode={onMode} />
        </div>
        <p className="agenda-empty">{mode === 'proximos' ? `No hay próximos partidos de ${label}.` : mode === 'resultados' ? `No hay resultados recientes de ${label}.` : `No hay partidos de ${label} ahora mismo.`}</p>
      </section>
    );
  }

  return (
    <section className="section gallery" aria-labelledby="galeria-titulo" aria-roledescription="carrusel">
      <div className="section-head">
        <div>
          <h2 id="galeria-titulo">Partidos</h2>
          <p className="num">
            {active + 1} de {matches.length} en {label}
          </p>
        </div>
        <ModeSwitch mode={mode} onMode={onMode} />
        <div className="gallery-controls">
          <button className="round-btn" type="button" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Partido anterior">
            <IconLeft />
          </button>
          <button className="round-btn" type="button" onClick={() => go(active + 1)} disabled={active === matches.length - 1} aria-label="Partido siguiente">
            <IconRight />
          </button>
        </div>
      </div>

      <div className="tv-track" ref={trackRef} onKeyDown={onKeyDown} data-testid="tv-track">
        {matches.map((m, i) => {
          const isActive = i === active;
          return (
            <div className="tv-slot" key={m.id}>
              <button
                ref={(el) => {
                  tvRefs.current[i] = el;
                }}
                type="button"
                className="tv"
                data-active={isActive}
                data-match={m.id}
                data-focus-key={`tv-${m.id}`}
                tabIndex={isActive ? 0 : -1}
                aria-current={isActive ? 'true' : undefined}
                aria-label={`${describe(m)} ${isActive ? 'Pulsa Enter para abrir la ficha.' : 'Pulsa para centrar.'}`}
                onClick={(e) => {
                  // La del centro se abre aunque la fila aún esté terminando de colocarse
                  if (isActive || centered() === i) onOpen(m, e.currentTarget.querySelector('.tv-screen'));
                  else go(i, true);
                }}
              >
                <div className="tv-3d">
                  <svg className="antenna" viewBox="0 0 140 64" aria-hidden="true">
                    <path className="rod rod-l" d="M70 58 L22 6" />
                    <path className="rod rod-r" d="M70 58 L118 6" />
                    <circle cx="22" cy="6" r="4.5" />
                    <circle cx="118" cy="6" r="4.5" />
                    <path className="base" d="M52 64 Q70 46 88 64 Z" />
                  </svg>
                  <div className="tv-shell">
                    <div className="tv-screen" data-vt-key={`tv-${m.id}`} data-comp-kind={compOf(m)?.kind} style={{ ...matchVars(m.sport, m.home, m.away), ['--comp' as string]: compOf(m)?.accent ?? 'var(--amber)' }}>
                      <div className="screen-tint" aria-hidden="true" />
                      <div className="screen-content" aria-hidden="true">
                        <div className="screen-top">
                          <CompBadge match={m} full size={18} />
                          <StatusBadge match={m} />
                        </div>
                        <div className="screen-teams">
                          <div className="screen-team">
                            <TeamLogo team={m.home} sport={m.sport} size={40} />
                            <div className="abbr">{m.home.short}</div>
                            <span className="full">{nick(m.home.name, m.sport)}</span>
                          </div>
                          <div className={`vs num${m.score ? ' score' : ''}`}>
                            {m.score ? (
                              <>
                                <RollNumber value={m.score.home} />–<RollNumber value={m.score.away} delay={120} />
                              </>
                            ) : (
                              'vs'
                            )}
                          </div>
                          <div className="screen-team">
                            <TeamLogo team={m.away} sport={m.sport} size={40} />
                            <div className="abbr">{m.away.short}</div>
                            <span className="full">{nick(m.away.name, m.sport)}</span>
                          </div>
                        </div>
                        <div className="screen-bottom">
                          <span>
                            <span className="big num">{m.status === 'live' ? (m.clock ?? 'En juego') : fmtTime(m.start)}</span>
                            <br />
                            {fmtDay(m.start)}
                          </span>
                          {(() => {
                            const sec = pickForMatch(secMap, m);
                            return sec ? (
                              <span className="screen-channel" data-testid="tv-section-channel">
                                ▶ {sec.pick.name}
                              </span>
                            ) : (
                              <span>
                                {m.sources.length} {m.sources.length === 1 ? 'fuente' : 'fuentes'}
                              </span>
                            );
                          })()}
                        </div>
                        {m.status !== 'scheduled' && <ProgressBar match={m} />}
                      </div>
                      <div className="screen-split" aria-hidden="true" />
                      <div className="screen-glass" aria-hidden="true" />
                      <div className="screen-static" aria-hidden="true" />
                    </div>
                    <div className="tv-chin" aria-hidden="true">
                      <span className="brand">TELE90</span>
                      <span className="channel num">CH {String(i + 1).padStart(2, '0')}</span>
                      <span className="grill" />
                      <span className="knob" />
                      <span className="knob" />
                      <span className="led" />
                    </div>
                  </div>
                  <div className="tv-feet" aria-hidden="true">
                    <span />
                    <span />
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {current && (
        <div className="now-showing" aria-live="polite">
          <strong>
            {current.home.name} – {current.away.name}
          </strong>
          <span>
            {current.competition}
            {current.venue ? `, ${current.venue}` : ''} <DemoBadge show={current.demo} />
          </span>
        </div>
      )}
      <p className="gallery-hint">
        <span className="keys">
          Usa <kbd>←</kbd> <kbd>→</kbd> para cambiar de partido y <kbd>Enter</kbd> para abrir el del centro.
        </span>
        <span className="touch">Desliza para cambiar de partido y toca la pantalla central para abrirlo.</span>
      </p>
    </section>
  );
}
