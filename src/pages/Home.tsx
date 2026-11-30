import { useState } from 'react';
import { Agenda } from '../components/Agenda';
import { Hero } from '../components/Hero';
import { SubNav } from '../components/SubNav';
import { TvGallery } from '../components/TvGallery';
import { gallery, type GalleryMode } from '../lib/agenda';
import { useStore } from '../lib/store';
import type { Match, Sport } from '../lib/types';

interface Props {
  sport: Sport;
  comp?: string;
  reduced: boolean;
  selectedId?: string;
  onSelect: (sport: Sport, id: string) => void;
  onOpen: (m: Match, el: HTMLElement | null, focusKey: string) => void;
}

export function Home({ sport, comp, reduced, selectedId, onSelect, onOpen }: Props) {
  const { matches, favorites, toggleFavorite, favTeams, ready, data } = useStore();
  const [mode, setMode] = useState<GalleryMode>('destacados');
  // El destacado: equipo seguido, después lo que está en directo o lo último que ha terminado.
  const featured = gallery(matches, sport, { favTeams, comp })[0] ?? null;
  const list = gallery(matches, sport, { mode, favTeams, comp });
  const tuning = !ready && data.mode === 'live';
  return (
    <main id="contenido" data-sport={sport} data-tuning={tuning || undefined}>
      <SubNav route={{ name: 'home', sport, comp }} />
      {tuning ? (
        <section className="tuning" aria-live="polite">
          <div className="tuning-screen" aria-hidden="true" />
          <p>Sintonizando los partidos de {sport === 'nfl' ? 'la NFL' : 'fútbol'}…</p>
        </section>
      ) : (
        <>
          <Hero match={featured} sport={sport} reduced={reduced} onOpen={(m) => onOpen(m, null, 'hero')} />
          <TvGallery
            key={`${sport}-${comp ?? 'todas'}-${mode}`}
            sport={sport}
            matches={list}
            mode={mode}
            onMode={setMode}
            selectedId={mode === 'destacados' ? selectedId : undefined}
            reduced={reduced}
            onSelect={(id) => onSelect(sport, id)}
            onOpen={(m, el) => onOpen(m, el, `tv-${m.id}`)}
          />
          <Agenda sport={sport} comp={comp} matches={matches} favorites={favorites} onToggleFavorite={toggleFavorite} onOpen={(m, el) => onOpen(m, el, `agenda-${m.id}`)} />
        </>
      )}
      <footer className="footnote">
        <span>Horas en Europe/Madrid.</span>
        {data.mode === 'live' && data.status === 'ok' ? (
          <span>Calendario, resultados y clasificaciones en tiempo real (ESPN). Las probabilidades son una estimación propia.</span>
        ) : (
          <span>Los partidos marcados como Demo usan resultados y estados simulados.</span>
        )}
        <span>Tele90 no aloja vídeo: reúne fuentes que tú eliges.</span>
      </footer>
    </main>
  );
}
