import { useEffect, useMemo, useState } from 'react';
import { countdown, RollNumber, DemoBadge, KIND_LABEL, KindIcon, langName, nick, ProgressBar, sourceSummary, StateLine, StatusBadge, TeamLogo } from '../components/bits';
import { matchVars, teamLook } from '../lib/teamLook';
import { favKey } from '../lib/agenda';
import { IconBack, IconPlus, IconStar } from '../components/icons';
import { Player } from '../components/Player';
import { emptySource, SourceFields, validateSource, type SourceDraft } from '../components/SourceFields';
import { expandEntry } from '../lib/catalog';
import { useStore } from '../lib/store';
import { fmtLong } from '../lib/time';
import type { Match, PlaybackState } from '../lib/types';
import { domainOf, isRelative } from '../lib/url';

interface Props {
  match: Match | undefined;
  selectedSource?: string;
  onSelectSource: (matchId: string, sourceId: string) => void;
  onBack: () => void;
}

export function MatchPage({ match, selectedSource, onSelectSource, onBack }: Props) {
  const { playback, setPlayback, online, favorites, toggleFavorite, addManual, favTeams, toggleFavTeam } = useStore();
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<SourceDraft>(emptySource);
  const [formMsg, setFormMsg] = useState<string | null>(null);

  const defaultSource = useMemo(() => match?.sources.find((s) => s.kind !== 'external') ?? match?.sources[0], [match]);
  const source = match?.sources.find((s) => s.id === selectedSource) ?? defaultSource ?? null;

  useEffect(() => {
    document.title = match ? `${match.home.short}–${match.away.short} | Tele90` : 'Partido no encontrado | Tele90';
    return () => {
      document.title = 'Tele90';
    };
  }, [match]);

  if (!match) {
    return (
      <main id="contenido" className="match-page page-enter">
        <div className="match-top">
          <button className="ghost" type="button" onClick={onBack}>
            <IconBack />
            Volver
          </button>
        </div>
        <div className="panel">
          <h2>No encontramos este partido</h2>
          <p>Puede que el catálogo de este dispositivo no lo tenga. Importa el catálogo desde el otro dispositivo o vuelve a la agenda.</p>
        </div>
      </main>
    );
  }

  const state = (id: string): PlaybackState | undefined => playback[id];
  const errored = (id: string) => playback[id]?.kind === 'error';
  // Siguiente fuente en el orden de la lista (dando la vuelta), saltando las que ya fallaron.
  const at = match.sources.findIndex((s) => s.id === source?.id);
  const rotated = [...match.sources.slice(at + 1), ...match.sources.slice(0, Math.max(0, at))];
  const candidates = rotated.filter((s) => !errored(s.id));
  const nextSource = candidates.find((s) => s.kind !== 'external') ?? candidates[0];
  const fav = favorites.includes(match.id);

  const select = (id: string) => {
    if (id === source?.id) return;
    onSelectSource(match.id, id);
    setAttempt(0);
  };

  const submitSource = () => {
    const err = validateSource(draft);
    if (err || !draft.url.trim()) {
      setFormMsg(err ?? 'Falta la URL.');
      return;
    }
    const { entries, errors } = expandEntry(
      {
        sport: match.sport,
        competition: match.competition,
        home: match.home,
        away: match.away,
        start: match.start,
        originId: match.originIds[0],
        source: { kind: draft.kind, provider: draft.provider, url: draft.url, lang: draft.lang || undefined },
      },
      'Alta manual',
    );
    if (errors.length) {
      setFormMsg(errors[0]);
      return;
    }
    const r = addManual(entries);
    setFormMsg(r.added ? 'Fuente añadida a esta ficha.' : 'Esa fuente ya estaba en la ficha.');
    if (r.added) setDraft(emptySource());
  };

  return (
    <main id="contenido" className="match-page page-enter" data-testid="match-page">
      <div className="match-top">
        <button className="ghost" type="button" onClick={onBack} data-testid="back">
          <IconBack />
          Volver
        </button>
        <button type="button" className="ghost" aria-pressed={fav} onClick={() => toggleFavorite(match.id)}>
          <IconStar filled={fav} style={fav ? { color: 'var(--amber)' } : undefined} />
          {fav ? 'En favoritos' : 'Añadir a favoritos'}
        </button>
      </div>

      <header className="match-head" style={matchVars(match.sport, match.home, match.away)}>
        <div className="match-band" aria-hidden="true" />
        <div className="meta">
          <StatusBadge match={match} />
          <span>{match.competition}</span>
          {match.venue && <span>{match.venue}</span>}
          <DemoBadge show={match.demo} />
        </div>
        <h1 className="match-title">
          <span className="side">
            <TeamLogo team={match.home} sport={match.sport} size={84} />
            <span className="name">
              {nick(match.home.name, match.sport)}
              <small>{match.home.name}</small>
            </span>
          </span>
          <span className="mid num">
            {match.score ? (
              <span className="mid-score">
                <RollNumber value={match.score.home} delay={260} />–<RollNumber value={match.score.away} delay={380} />
              </span>
            ) : (
              'vs'
            )}
            {match.status !== 'scheduled' && match.clock && <small>{match.clock}</small>}
          </span>
          <span className="side away">
            <TeamLogo team={match.away} sport={match.sport} size={84} />
            <span className="name">
              {nick(match.away.name, match.sport)}
              <small>{match.away.name}</small>
            </span>
          </span>
        </h1>
        <ProgressBar match={match} />
        <div className="follow-row">
          {(['home', 'away'] as const).map((side) => {
            const key = favKey(match.sport, match[side]);
            const on = favTeams.includes(key);
            return (
              <button key={side} type="button" className="follow-btn" aria-pressed={on} onClick={() => toggleFavTeam(key)}>
                <IconStar filled={on} />
                {on ? `Siguiendo a ${nick(match[side].name, match.sport)}` : `Seguir a ${nick(match[side].name, match.sport)}`}
              </button>
            );
          })}
        </div>
      </header>

      <dl className="facts" data-testid="match-facts">
        <div>
          <dt>Inicio</dt>
          <dd className="num">
            {fmtLong(match.start)} h<span>Hora de Madrid (Europe/Madrid)</span>
          </dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>
            {match.status === 'live' ? `En directo${match.clock ? `, ${match.clock}` : ''}` : match.status === 'final' ? 'Finalizado' : (countdown(match.start) ?? 'Programado')}
            {match.demo && <span>Resultado y estado simulados (demo)</span>}
          </dd>
        </div>
        <div>
          <dt>Sede</dt>
          <dd>
            {match.venue ?? 'Sin confirmar'}
            {(match.city ?? teamLook(match.sport, match.home).city) && <span>{match.city ?? teamLook(match.sport, match.home).city}</span>}
          </dd>
        </div>
        <div>
          <dt>Fuentes</dt>
          <dd>
            {(() => {
              const { kinds, langText } = sourceSummary(match);
              const parts = [
                kinds.video ? `${kinds.video} directo` : null,
                kinds.embed ? `${kinds.embed} embed` : null,
                kinds.external ? `${kinds.external} ${kinds.external === 1 ? 'externa' : 'externas'}` : null,
              ].filter(Boolean);
              return (
                <>
                  {parts.length ? parts.join(', ') : 'Ninguna todavía'}
                  {langText && <span>{langText}</span>}
                  {match.tv && <span>TV en EE. UU.: {match.tv}</span>}
                </>
              );
            })()}
          </dd>
        </div>
      </dl>

      <div className="watch">
        <Player
          source={source}
          state={source ? state(source.id) : undefined}
          online={online}
          attempt={attempt}
          hasAlternative={!!nextSource}
          onState={(s) => source && setPlayback(source.id, s)}
          onTryNext={() => nextSource && select(nextSource.id)}
          onRetry={() => {
            if (source) setPlayback(source.id, { kind: 'loading' });
            setAttempt((a) => a + 1);
          }}
        />

        <aside className="sources" aria-labelledby="fuentes-titulo">
          <h2 id="fuentes-titulo">
            Fuentes <span className="num">{match.sources.length}</span>
          </h2>
          {match.sources.length === 0 ? (
            <p className="note">Este partido aún no tiene fuentes.</p>
          ) : (
            <ul className="source-list" data-testid="source-list">
              {match.sources.map((s) => (
                <li key={s.id}>
                  <button type="button" className="source-btn" aria-pressed={s.id === source?.id} onClick={() => select(s.id)} data-source={s.id}>
                    <span className="kind-icon">
                      <KindIcon kind={s.kind} />
                    </span>
                    <span>
                      <strong>{s.provider}</strong>
                      <span className="line">
                        <span>{KIND_LABEL[s.kind]}</span>
                        <span>{isRelative(s.url) ? 'Tele90 (local)' : domainOf(s.url)}</span>
                        {langName(s.lang) && <span>{langName(s.lang)}</span>}
                      </span>
                      <StateLine state={s.kind === 'external' ? { kind: 'external' } : playback[s.id]} kind={s.kind} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="add-source">
            {!adding ? (
              <button type="button" className="ghost" onClick={() => setAdding(true)}>
                <IconPlus />
                Añadir fuente
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitSource();
                }}
              >
                <SourceFields value={draft} onChange={setDraft} idPrefix="ficha" />
                <div className="row-actions">
                  <button className="small-btn primary" type="submit">
                    Guardar fuente
                  </button>
                  <button className="small-btn" type="button" onClick={() => setAdding(false)}>
                    Cancelar
                  </button>
                </div>
                {formMsg && (
                  <p className="note" role="status">
                    {formMsg}
                  </p>
                )}
              </form>
            )}
          </div>
          <p className="note">Tele90 no muestra anuncios. Lo que veas en webs y reproductores de terceros depende de cada proveedor.</p>
        </aside>
      </div>
    </main>
  );
}
