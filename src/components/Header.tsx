import { useEffect, useState } from 'react';
import { hrefFor } from '../lib/router';
import { fmtSaved } from '../lib/time';
import { useStore } from '../lib/store';
import type { Sport } from '../lib/types';
import { IconFootball, IconLibrary, IconOffline, IconSoccer, IconTv } from './icons';

export function Header({ sport, onSport, tvActive }: { sport: Sport | null; onSport: (s: Sport) => void; tvActive?: boolean }) {
  const { pending, doubts, online, offlineSnapshot } = useStore();
  const attention = pending.length + doubts.length;
  const [scrolled, setScrolled] = useState(false);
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
          <IconTv />
          <span>Tele90</span>
        </a>
        <nav className="sport-switch" data-sport={sport ?? 'none'} aria-label="Deporte">
          {sport && <span className="thumb" aria-hidden="true" />}
          {(['nfl', 'futbol'] as Sport[]).map((s) => (
            <a
              key={s}
              href={hrefFor({ name: 'home', sport: s })}
              aria-current={sport === s ? 'page' : undefined}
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
        <a className="icon-btn tv-link" href={hrefFor({ name: 'tv' })} aria-current={tvActive ? 'page' : undefined} aria-label="TV" data-testid="tv-link">
          <IconTv />
          <span className="label">TV</span>
        </a>
        <a className="icon-btn" href={hrefFor({ name: 'catalog' })} data-count={attention || undefined} aria-label={attention ? `Catálogo, ${attention} avisos` : 'Catálogo'}>
          <IconLibrary />
          <span className="label">Catálogo</span>
        </a>
      </header>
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
