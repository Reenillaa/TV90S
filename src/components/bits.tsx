import type { Match, PlaybackState, Source, Sport } from '../lib/types';
import { fmtTime } from '../lib/time';
import { IconAlert, IconCheck, IconDots, IconEmbed, IconExternal, IconOffline, IconQuestion, IconSignal } from './icons';

export function TeamBadge({ short, sport, size = 52 }: { short: string; sport: Sport; size?: number }) {
  return (
    <span className="team-badge" data-sport={sport} style={{ ['--size' as string]: `${size}px` }} aria-hidden="true">
      {short}
    </span>
  );
}

export function StatusBadge({ match }: { match: Match }) {
  if (match.status === 'live')
    return (
      <span className="badge live">
        <span className="dot" aria-hidden="true" />
        En directo
      </span>
    );
  if (match.status === 'final') return <span className="badge final">Final</span>;
  return <span className="badge num">{fmtTime(match.start)}</span>;
}

export function DemoBadge({ show }: { show: boolean }) {
  return show ? (
    <span className="badge demo" title="Datos y resultados simulados">
      Demo
    </span>
  ) : null;
}

/** Apodo para el marcador: «Patriots» en NFL, nombre completo en fútbol. */
export function nick(name: string, sport: Sport) {
  if (sport === 'nfl') {
    const parts = name.split(' ');
    return parts[parts.length - 1];
  }
  return name;
}

export function scoreText(m: Match) {
  return m.score ? `${m.score.home}–${m.score.away}` : null;
}

export const KIND_LABEL: Record<Source['kind'], string> = {
  video: 'Vídeo directo',
  embed: 'Embed oficial',
  external: 'Página externa',
};

export function KindIcon({ kind }: { kind: Source['kind'] }) {
  if (kind === 'video') return <IconSignal />;
  if (kind === 'embed') return <IconEmbed />;
  return <IconExternal />;
}

const LANGS: Record<string, string> = { es: 'Español', en: 'Inglés', ca: 'Catalán', pt: 'Portugués', fr: 'Francés', de: 'Alemán', it: 'Italiano' };
export const langName = (code?: string) => (code ? (LANGS[code.toLowerCase()] ?? code) : null);

export function stateText(s: PlaybackState | undefined, kind: Source['kind']): string {
  if (!s || s.kind === 'idle') return kind === 'external' ? 'Se abre en el proveedor' : 'Sin probar';
  switch (s.kind) {
    case 'loading':
      return 'Cargando';
    case 'ready':
      return 'Lista para reproducir';
    case 'playing':
      return 'Reproducción confirmada';
    case 'unverified':
      return 'Reproducción sin verificar';
    case 'external':
      return 'Se abre en el proveedor';
    case 'offline':
      return 'Necesita conexión';
    case 'error':
      return s.cause === 'compat'
        ? 'Error de compatibilidad'
        : s.cause === 'access'
          ? 'Acceso denegado'
          : s.cause === 'network'
            ? 'Error de red'
            : 'No se pudo reproducir';
  }
}

export function StateLine({ state, kind }: { state?: PlaybackState; kind: Source['kind'] }) {
  const k = state?.kind ?? 'idle';
  const icon =
    k === 'playing' || k === 'ready' ? <IconCheck /> : k === 'error' ? <IconAlert /> : k === 'unverified' ? <IconQuestion /> : k === 'offline' ? <IconOffline /> : k === 'external' || (k === 'idle' && kind === 'external') ? <IconExternal /> : <IconDots />;
  return (
    <span className="state" data-kind={k}>
      {icon}
      {stateText(state, kind)}
    </span>
  );
}
