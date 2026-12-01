import { useCallback, useEffect, useRef, useState } from 'react';
import { compsOf } from '../data/competitions';
import { hrefFor } from '../lib/router';
import { fmtSaved } from '../lib/time';
import { useStore } from '../lib/store';
import type { Sport } from '../lib/types';
import { IconCalendar, IconClose, IconFootball, IconLibrary, IconMenu, IconOffline, IconSoccer, IconStar, IconTv } from './icons';
import { CompLogo } from './SubNav';

/** Logo de Tele90: tele retro con la pantalla encendida y «90» en ámbar. */
export function BrandLogo({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-logo" width={size} height={size * 0.9} viewBox="0 0 40 36" aria-hidden="true">
      <defs>
        <linearGradient id="t90-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd25a" />
          <stop offset="0.55" stopColor="#ffb000" />
          <stop offset="1" stopColor="#ff5a1f" />
        </linearGradient>
        <linearGradient id="t90-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3a3a" />
          <stop offset="1" stopColor="#1b1b1b" />
        </linearGradient>
      </defs>
      <path d="M13 2.5 20 8l7-5.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13" cy="2.5" r="1.6" fill="#ffb000" />
      <circle cx="27" cy="2.5" r="1.6" fill="#ffb000" />
      <rect x="1.5" y="8" width="37" height="25" rx="7" fill="url(#t90-body)" stroke="#fff" strokeWidth="1.6" />
      <rect x="5" y="11.5" width="23" height="18" rx="4.5" fill="url(#t90-screen)" />
      <path d="M5 15.5h23M5 19.5h23M5 23.5h23M5 27.5h23" stroke="#000" strokeOpacity="0.12" strokeWidth="1" />
      <ellipse cx="12" cy="15" rx="5" ry="2.2" fill="#fff" opacity="0.35" />
      <circle cx="33" cy="15.5" r="1.9" fill="#fff" />
      <circle cx="33" cy="21.5" r="1.9" fill="#fff" opacity="0.6" />
      <rect x="31" y="26" width="4" height="3" rx="1" fill="#ff5a1f" className="brand-led" />
    </svg>
  );
}

function Menu({ open, onClose, sport }: { open: boolean; onClose: () => void; sport: Sport | null }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    addEventListener('hashchange', onClose);
    panel.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('hashchange', onClose);
    };
  }, [open, onClose]);
  if (!open) return null;
  const block = (s: Sport) => (
    <section className="menu-block" data-sport={s}>
      <h3>
        {s === 'nfl' ? <IconFootball /> : <IconSoccer />}
        {s === 'nfl' ? 'NFL' : 'Fútbol'}
      </h3>
      <div className="menu-links">
        <a href={hrefFor({ name: 'home', sport: s })}>Partidos</a>
        <a href={hrefFor({ name: 'standings', sport: s, comp: s === 'nfl' ? 'nfl' : 'esp.1' })}>Clasificación</a>
        <a href={hrefFor({ name: 'map', sport: s, comp: s === 'nfl' ? 'nfl' : 'esp.1' })}>Mapa</a>
        <a href={hrefFor({ name: 'calendar', sport: s })}>Calendario</a>
      </div>
    </section>
  );
  return (
    <div className="menu-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()} data-testid="menu">
      <div className="menu-panel" ref={panel} role="dialog" aria-modal="true" aria-label="Menú">
        <div className="menu-head">
          <span className="menu-brand">
            <BrandLogo size={30} /> Menú
          </span>
          <button type="button" className="icon-btn round" onClick={onClose} aria-label="Cerrar menú">
            <IconClose />
          </button>
        </div>
        <div className="menu-quick">
          <a className="menu-tile" data-tile="tv" href={hrefFor({ name: 'tv' })}>
            <IconTv />
            <span>
              <strong>TV</strong>
              <em>Tus canales y la programación</em>
            </span>
          </a>
          <a className="menu-tile" data-tile="cal" href={hrefFor({ name: 'calendar', sport: sport ?? undefined })}>
            <IconCalendar />
            <span>
              <strong>Calendario</strong>
              <em>Todos los partidos por días</em>
            </span>
          </a>
          <a className="menu-tile" data-tile="teams" href={hrefFor({ name: 'teams', sport: sport ?? undefined })}>
            <IconStar filled />
            <span>
              <strong>Mis equipos</strong>
              <em>Elige a quién sigues</em>
            </span>
          </a>
          <a className="menu-tile" data-tile="cat" href={hrefFor({ name: 'catalog' })}>
            <IconLibrary />
            <span>
              <strong>Catálogo</strong>
              <em>Fuentes, feeds y ajustes</em>
            </span>
          </a>
        </div>
        {block('nfl')}
        {block('futbol')}
        <section className="menu-block">
          <h3>Competiciones</h3>
          <div className="menu-comps">
            {compsOf('futbol').map((c) => (
              <a key={c.id} href={hrefFor({ name: 'home', sport: 'futbol', comp: c.id })} className="comp-chip" style={{ ['--accent' as string]: c.accent }} data-comp={c.id}>
                <CompLogo id={c.id} size={22} />
                {c.short}
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function Header({ sport, onSport, tvActive, active }: { sport: Sport | null; onSport: (s: Sport) => void; tvActive?: boolean; active?: 'calendar' | 'teams' | 'catalog' }) {
  const { pending, doubts, online, offlineSnapshot } = useStore();
  const attention = pending.length + doubts.length;
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="header" data-scrolled={scrolled}>
        <a className="wordmark" href={hrefFor({ name: 'home', sport: sport ?? 'nfl' })} aria-label="Tele90, inicio">
          <BrandLogo />
          <span className="wordmark-text">
            TELE<b>90</b>
          </span>
        </a>
        <nav className="sport-switch" data-sport={sport ?? 'none'} aria-label="Deporte">
          {sport && <span className="thumb" aria-hidden="true" />}
          {(['nfl', 'futbol'] as Sport[]).map((s) => (
            <a
              key={s}
              href={hrefFor({ name: 'home', sport: s })}
              aria-current={sport === s ? 'page' : undefined}
              data-s={s}
              onClick={(e) => {
                e.preventDefault();
                onSport(s);
              }}
            >
              {s === 'nfl' ? <IconFootball /> : <IconSoccer />}
              {s === 'nfl' ? 'NFL' : 'Fútbol'}
            </a>
          ))}
        </nav>
        <a className="icon-btn cal-link" href={hrefFor({ name: 'calendar', sport: sport ?? undefined })} aria-current={active === 'calendar' ? 'page' : undefined} aria-label="Calendario" data-testid="cal-link">
          <IconCalendar />
          <span className="label">Calendario</span>
        </a>
        <a className="icon-btn tv-link" href={hrefFor({ name: 'tv' })} aria-current={tvActive ? 'page' : undefined} aria-label="TV" data-testid="tv-link">
          <IconTv />
          <span className="label">TV</span>
        </a>
        <a className="icon-btn cat-link" href={hrefFor({ name: 'catalog' })} aria-current={active === 'catalog' ? 'page' : undefined} data-count={attention || undefined} aria-label={attention ? `Catálogo, ${attention} avisos` : 'Catálogo'}>
          <IconLibrary />
          <span className="label">Catálogo</span>
        </a>
        <button type="button" className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Menú" aria-expanded={menu} data-testid="menu-btn">
          <IconMenu />
        </button>
      </header>
      <Menu open={menu} onClose={closeMenu} sport={sport} />
      {!online && (
        <div className="offline-bar" role="status">
          <IconOffline />
          <span>
            <strong>Sin conexión.</strong>{' '}
            {offlineSnapshot ? `Agenda guardada el ${fmtSaved(offlineSnapshot.savedAt)}.` : 'Aún no hay una agenda guardada en este dispositivo.'} Para reproducir hace falta conexión.
          </span>
        </div>
      )}
    </>
  );
}
