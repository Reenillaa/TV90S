import { useState } from 'react';
import { useWikiLogos } from '../lib/logos';
import { teamLook, useLogosEnabled } from '../lib/teamLook';
import type { Match, PlaybackState, Source, Sport, Team } from '../lib/types';
import { fmtTime } from '../lib/time';
import { IconAlert, IconCheck, IconDots, IconEmbed, IconExternal, IconOffline, IconQuestion, IconSignal } from './icons';

/**
 * Escudo del equipo. Con escudo disponible se muestra sobre una placa clara;
 * si no hay escudo, falla la carga o se desactivan, monograma con los colores del equipo.
 */
export function TeamLogo({ team, sport, size = 52 }: { team: Team; sport: Sport; size?: number }) {
  const enabled = useLogosEnabled();
  const wiki = useWikiLogos(enabled);
  const look = teamLook(sport, team, wiki);
  // Un reintento (tras una pausa) antes de pasar al monograma: los CDN a veces limitan ráfagas.
  const [tries, setTries] = useState<{ src: string | null; n: number }>({ src: null, n: 0 });
  const n = tries.src === look.logo ? tries.n : 0;
  const url = enabled && look.logo && n < 2 ? (n === 1 ? `${look.logo}${look.logo.includes('?') ? '&' : '?'}r=1` : look.logo) : null;
  const style = { ['--size' as string]: `${size}px`, ['--c1' as string]: look.c1, ['--c2' as string]: look.c2, ['--mono-ink' as string]: look.ink };
  return (
    <span className="team-logo" data-sport={sport} data-kind={url ? 'logo' : 'mono'} style={style} aria-hidden="true">
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => {
            if (n === 0) setTimeout(() => setTries({ src: look.logo, n: 1 }), 1500);
            else setTries({ src: look.logo, n: 2 });
          }}
        />
      ) : (
        <span className="mono">{team.short}</span>
      )}
    </span>
  );
}

/** Progreso del partido a partir del reloj («3.er cuarto 08:12», «Min 52»). */
export function matchProgress(m: Match): { pct: number; segments: number; label: string } | null {
  const segments = m.sport === 'nfl' ? 4 : 2;
  if (m.status === 'final') return { pct: 100, segments, label: 'Final' };
  if (m.status !== 'live') return null;
  const clock = m.clock ?? '';
  if (m.sport === 'nfl') {
    const q = /(\d)\.?\s*(?:er|º|o)?\s*cuarto/i.exec(clock) ?? /Q(\d)/i.exec(clock);
    const t = /(\d{1,2}):(\d{2})/.exec(clock);
    if (q) {
      const quarter = Math.min(4, Number(q[1]));
      const left = t ? Number(t[1]) + Number(t[2]) / 60 : 7.5;
      const played = (quarter - 1) * 15 + Math.max(0, 15 - left);
      return { pct: Math.min(100, (played / 60) * 100), segments, label: `${quarter}.º cuarto${t ? `, quedan ${t[1]}:${t[2]}` : ''}` };
    }
  } else {
    const min = /(\d{1,3})/.exec(clock);
    if (min) return { pct: Math.min(100, (Number(min[1]) / 90) * 100), segments, label: `Minuto ${min[1]}` };
  }
  const elapsed = (Date.now() - Date.parse(m.start)) / 60000;
  const total = m.sport === 'nfl' ? 190 : 110;
  return { pct: Math.max(2, Math.min(98, (elapsed / total) * 100)), segments, label: 'En juego' };
}

export function ProgressBar({ match }: { match: Match }) {
  const p = matchProgress(match);
  if (!p) return null;
  return (
    <div className="progress" data-status={match.status} role="img" aria-label={`Progreso del partido: ${p.label}`}>
      <div className="progress-track">
        <span className="progress-fill" style={{ width: `${p.pct}%` }} />
        {Array.from({ length: p.segments - 1 }, (_, i) => (
          <span key={i} className="progress-tick" style={{ left: `${((i + 1) / p.segments) * 100}%` }} />
        ))}
      </div>
      <span className="progress-label num">{p.label}</span>
    </div>
  );
}

/** «Empieza en 2 h 15 min», «Empieza mañana a las 19:00»… */
export function countdown(iso: string, now = Date.now()): string | null {
  const diff = Date.parse(iso) - now;
  if (diff <= 0) return null;
  const min = Math.round(diff / 60000);
  if (min < 60) return `Empieza en ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return `Empieza en ${h} h${m ? ` ${m} min` : ''}`;
  const d = Math.round(h / 24);
  return `Empieza en ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Resumen de las fuentes: tipos e idiomas disponibles. */
export function sourceSummary(m: Match) {
  const kinds = { video: 0, embed: 0, external: 0 } as Record<Source['kind'], number>;
  const langs = new Set<string>();
  for (const s of m.sources) {
    kinds[s.kind]++;
    const l = langName(s.lang);
    if (l) langs.add(l.toLowerCase());
  }
  const list = [...langs];
  const langText = list.length ? list.map((l, i) => (i === 0 ? l[0].toUpperCase() + l.slice(1) : l)).join(list.length > 1 ? ', ' : '') : null;
  return { kinds, langText };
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

/**
 * Número de marcador que «rueda» hasta su valor, como un odómetro de estadio.
 * El lector de pantalla oye el número; la tira de dígitos es decorativa.
 * Con «reducir movimiento» la animación termina al instante en el valor final.
 */
export function RollNumber({ value, delay = 0 }: { value: number; delay?: number }) {
  const digits = String(value).split('');
  return (
    <span className="roll" key={value}>
      <span className="sr-only">{value}</span>
      <span className="roll-digits" aria-hidden="true">
        {digits.map((d, i) => (
          <span className="roll-col" key={i} style={{ ['--digit' as string]: Number(d), ['--delay' as string]: `${delay + i * 90}ms` }}>
            <span className="roll-strip">
              {'0123456789'.split('').map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
