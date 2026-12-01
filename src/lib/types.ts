export type Sport = 'nfl' | 'futbol';
export type MatchStatus = 'scheduled' | 'live' | 'final';
export type SourceKind = 'video' | 'embed' | 'external';
export type VideoFormat = 'hls' | 'ts' | 'mp4' | 'webm' | 'auto';

export interface Team {
  name: string;
  short: string;
  /** Opcional en importaciones: colores [principal, secundario] en hexadecimal. */
  colors?: [string, string];
  /** Opcional en importaciones: URL https del escudo. */
  logo?: string;
}

export interface Source {
  id: string;
  kind: SourceKind;
  provider: string;
  url: string;
  lang?: string;
  format?: VideoFormat;
  /** Canales de TV: si no es HLS, probar como MPEG-TS directo (y avisar si llega sin imagen). */
  tryTs?: boolean;
  /** Procedencia: «Demo», «Alta manual», «Archivo JSON» o la URL del feed. */
  origin: string;
}

/**
 * Una emisión: un partido visto desde una sola fuente.
 * Es la unidad que se guarda e importa; las fichas se construyen agrupándolas.
 */
export interface Entry {
  key: string;
  sport: Sport;
  competition: string;
  home: Team;
  away: Team;
  start: string;
  status?: MatchStatus;
  score?: { home: number; away: number };
  clock?: string;
  originId?: string;
  demo?: boolean;
  venue?: string;
  /** Datos en tiempo real: competición (id ESPN), ciudad, cadenas de TV y ronda. */
  comp?: string;
  city?: string;
  tv?: string;
  round?: string;
  source?: Source;
  addedAt: string;
}

export interface Match {
  id: string;
  sport: Sport;
  competition: string;
  home: Team;
  away: Team;
  start: string;
  status: MatchStatus;
  score?: { home: number; away: number };
  clock?: string;
  demo: boolean;
  venue?: string;
  comp?: string;
  city?: string;
  tv?: string;
  round?: string;
  /** Viene de la fuente de datos en tiempo real. */
  live?: boolean;
  originIds: string[];
  signatures: string[];
  teamKeys: [string, string];
  sources: Source[];
}

export interface Correction {
  type: 'merge' | 'split';
  a: string;
  b: string;
  /** Alias aprendidos al unir: [clave equipo importado, clave equipo canónico]. */
  aliases?: [string, string][];
  at: string;
}

export interface Doubt {
  a: Match;
  b: Match;
  reason: string;
}

export interface PendingSource {
  id: string;
  entry: Entry;
  feedUrl: string;
  domain: string;
  receivedAt: string;
}

export type PlaybackState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'playing' }
  | { kind: 'unverified' }
  | { kind: 'external' }
  | { kind: 'offline' }
  | { kind: 'error'; cause: 'compat' | 'access' | 'network' | 'unknown'; detail?: string };
