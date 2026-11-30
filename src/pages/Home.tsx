import { Agenda } from '../components/Agenda';
import { Hero } from '../components/Hero';
import { TvGallery } from '../components/TvGallery';
import { gallery } from '../lib/agenda';
import { useStore } from '../lib/store';
import type { Match, Sport } from '../lib/types';

interface Props {
  sport: Sport;
  reduced: boolean;
  selectedId?: string;
  onSelect: (sport: Sport, id: string) => void;
  onOpen: (m: Match, el: HTMLElement | null, focusKey: string) => void;
}

export function Home({ sport, reduced, selectedId, onSelect, onOpen }: Props) {
  const { matches, favorites, toggleFavorite } = useStore();
  const list = gallery(matches, sport);
  const featured = list[0] ?? null;
  return (
    <main id="contenido" data-sport={sport}>
      <Hero match={featured} sport={sport} reduced={reduced} onOpen={(m) => onOpen(m, null, 'hero')} />
      <TvGallery
        sport={sport}
        matches={list}
        selectedId={selectedId}
        reduced={reduced}
        onSelect={(id) => onSelect(sport, id)}
        onOpen={(m, el) => onOpen(m, el, `tv-${m.id}`)}
      />
      <Agenda sport={sport} matches={matches} favorites={favorites} onToggleFavorite={toggleFavorite} onOpen={(m, el) => onOpen(m, el, `agenda-${m.id}`)} />
      <footer className="footnote">
        <span>Horas en Europe/Madrid.</span>
        <span>Los partidos marcados como Demo usan resultados y estados simulados.</span>
        <span>Tele90 no aloja vídeo: reúne fuentes que tú eliges.</span>
      </footer>
    </main>
  );
}
