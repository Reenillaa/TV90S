import type { Sport, SourceKind } from '../lib/types';

export interface OfficialSource {
  kind: SourceKind;
  provider: string;
  url: string;
  lang?: string;
}

export interface Competition {
  /** Identificador ESPN («nfl», «esp.1», «uefa.champions»…). */
  id: string;
  sport: Sport;
  /** Ruta de la API: «football/nfl», «soccer/esp.1». */
  path: string;
  name: string;
  short: string;
  /** Tipo: liga con clasificación, fase liga de la Champions o copa por rondas. */
  kind: 'nfl' | 'league' | 'ucl' | 'cup';
  /** Color de identidad para chips y cabeceras. */
  accent: string;
  /** Escudo oficial fijo (ESPN), para que salga aunque esa competición no tenga datos ahora. */
  logo?: string;
  /** Zonas por defecto (se sustituyen por las que marque la clasificación cuando existan). */
  zones?: { top: number; topLabel: string; second?: number; secondLabel?: string; bottom?: number; bottomLabel?: string };
  /**
   * Proveedores oficiales sugeridos en España. Los derechos cambian por temporada:
   * se muestran como páginas externas y el usuario puede añadir o quitar fuentes.
   */
  sources: OfficialSource[];
  /** Canal oficial de YouTube con resúmenes (se busca dentro de él). */
  youtube?: string;
  /** Palabra para buscar el resumen en ese canal. */
  highlightsWord?: string;
}

const MOVISTAR: OfficialSource = { kind: 'external', provider: 'Movistar Plus+', url: 'https://www.movistarplus.es/', lang: 'es' };
const DAZN: OfficialSource = { kind: 'external', provider: 'DAZN', url: 'https://www.dazn.com/es-ES/home', lang: 'es' };

export const COMPETITIONS: Competition[] = [
  {
    id: 'nfl', youtube: 'NFL', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500-dark/nfl.png', highlightsWord: 'highlights',
    sport: 'nfl',
    path: 'football/nfl',
    name: 'NFL',
    short: 'NFL',
    kind: 'nfl',
    accent: '#013369',
    sources: [{ kind: 'external', provider: 'DAZN (NFL Game Pass)', url: 'https://www.dazn.com/es-ES/home', lang: 'en' }],
  },
  { id: 'esp.1', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/15.png', youtube: 'LaLiga', highlightsWord: 'resumen', sport: 'futbol', path: 'soccer/esp.1', name: 'LaLiga', short: 'LaLiga', kind: 'league', accent: '#FF4B44', zones: { top: 4, topLabel: 'Champions', second: 2, secondLabel: 'Europa League', bottom: 3, bottomLabel: 'Descenso' }, sources: [MOVISTAR, DAZN] },
  { id: 'eng.1', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png', youtube: 'premierleague', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/eng.1', name: 'Premier League', short: 'Premier', kind: 'league', accent: '#7B2CBF', zones: { top: 4, topLabel: 'Champions', second: 1, secondLabel: 'Europa League', bottom: 3, bottomLabel: 'Descenso' }, sources: [] },
  { id: 'ita.1', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/12.png', youtube: 'seriea', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/ita.1', name: 'Serie A', short: 'Serie A', kind: 'league', accent: '#008FD7', zones: { top: 4, topLabel: 'Champions', second: 2, secondLabel: 'Europa League', bottom: 3, bottomLabel: 'Descenso' }, sources: [] },
  { id: 'ger.1', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/10.png', youtube: 'Bundesliga', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/ger.1', name: 'Bundesliga', short: 'Bundesliga', kind: 'league', accent: '#D20515', zones: { top: 4, topLabel: 'Champions', second: 2, secondLabel: 'Europa League', bottom: 2, bottomLabel: 'Descenso' }, sources: [] },
  { id: 'fra.1', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/9.png', youtube: 'Ligue1', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/fra.1', name: 'Ligue 1', short: 'Ligue 1', kind: 'league', accent: '#DAE025', zones: { top: 3, topLabel: 'Champions', second: 1, secondLabel: 'Europa League', bottom: 2, bottomLabel: 'Descenso' }, sources: [] },
  { id: 'uefa.champions', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/2.png', youtube: 'UEFA', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/uefa.champions', name: 'Champions League', short: 'Champions', kind: 'ucl', accent: '#2B59C3', zones: { top: 8, topLabel: 'Octavos', second: 16, secondLabel: 'Playoff', bottom: 12, bottomLabel: 'Eliminado' }, sources: [MOVISTAR] },
  { id: 'uefa.europa', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/2310.png', youtube: 'UEFA', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/uefa.europa', name: 'Europa League', short: 'Europa League', kind: 'ucl', accent: '#F68E00', zones: { top: 8, topLabel: 'Octavos', second: 16, secondLabel: 'Playoff', bottom: 12, bottomLabel: 'Eliminado' }, sources: [MOVISTAR] },
  { id: 'uefa.europa.conf', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/20296.png', youtube: 'UEFA', highlightsWord: 'highlights', sport: 'futbol', path: 'soccer/uefa.europa.conf', name: 'Conference League', short: 'Conference', kind: 'ucl', accent: '#00BE14', zones: { top: 8, topLabel: 'Octavos', second: 16, secondLabel: 'Playoff', bottom: 12, bottomLabel: 'Eliminado' }, sources: [MOVISTAR] },
  { id: 'esp.copa_del_rey', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/80.png', youtube: 'RFEF', highlightsWord: 'resumen', sport: 'futbol', path: 'soccer/esp.copa_del_rey', name: 'Copa del Rey', short: 'Copa', kind: 'cup', accent: '#C8102E', sources: [{ kind: 'external', provider: 'RTVE Play', url: 'https://www.rtve.es/play/', lang: 'es' }, MOVISTAR] },
  { id: 'esp.super_cup', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/431.png', youtube: 'RFEF', highlightsWord: 'resumen', sport: 'futbol', path: 'soccer/esp.super_cup', name: 'Supercopa de España', short: 'Supercopa', kind: 'cup', accent: '#D4A017', sources: [MOVISTAR] },
];

export const compById = (id?: string) => COMPETITIONS.find((c) => c.id === id);
export const compsOf = (sport: Sport) => COMPETITIONS.filter((c) => c.sport === sport);

/** Pistas para reconocer la competición por su nombre (partidos importados o de la demo). */
const NAME_HINTS: [RegExp, string][] = [
  [/supercopa/i, 'esp.super_cup'],
  [/copa del rey|copa de s\.?m|\bcopa\b/i, 'esp.copa_del_rey'],
  [/conference/i, 'uefa.europa.conf'],
  [/europa league|\buel\b/i, 'uefa.europa'],
  [/champions|\bucl\b/i, 'uefa.champions'],
  [/laliga|la liga|primera divisi/i, 'esp.1'],
  [/premier/i, 'eng.1'],
  [/serie a/i, 'ita.1'],
  [/bundesliga/i, 'ger.1'],
  [/ligue 1/i, 'fra.1'],
  [/\bnfl\b/i, 'nfl'],
];

/** Competición de un partido: la de los datos en vivo o, si no hay, la que diga su nombre. */
export function compOf(m: { sport: Sport; comp?: string; competition: string }): Competition | undefined {
  const direct = compById(m.comp);
  if (direct) return direct;
  for (const [re, id] of NAME_HINTS) if (re.test(m.competition)) return compById(id);
  return m.sport === 'nfl' ? compById('nfl') : undefined;
}
