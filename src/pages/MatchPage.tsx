import { useEffect, useMemo, useRef, useState } from 'react';
import { countdown, RollNumber, DemoBadge, KIND_LABEL, KindIcon, langName, nick, ProgressBar, sourceSummary, StateLine, StatusBadge, TeamLogo } from '../components/bits';
import { matchVars, teamLook } from '../lib/teamLook';
import { favKey } from '../lib/agenda';
import { IconBack, IconClose, IconPlay, IconPlus, IconStar } from '../components/icons';
import { Player } from '../components/Player';
import { CompBadge } from '../components/SubNav';
import { emptySource, SourceFields, validateSource, type SourceDraft } from '../components/SourceFields';
import { entrySig, expandEntry } from '../lib/catalog';
import { useHighlights } from '../lib/live/youtube';
import { detectLink } from '../lib/linkmatch';
import { hrefFor } from '../lib/router';
import { useStore } from '../lib/store';
import { fmtDay, fmtLong } from '../lib/time';
import type { Match, PlaybackState, Source } from '../lib/types';
import { domainOf, isRelative, toEmbedUrl } from '../lib/url';
import { playableHere } from '../lib/iptv';
import { channelFromPick, pickForMatch, sectionLabel, sourceFromPick, useSections } from '../lib/sections';
import { useSpares } from '../lib/spares';
import { OpenOutside } from './TvPage';

interface Props {
  match: Match | undefined;
  selectedSource?: string;
  onSelectSource: (matchId: string, sourceId: string) => void;
  onBack: () => void;
}

export function MatchPage({ match, selectedSource, onSelectSource, onBack }: Props) {
  const { playback, setPlayback, online, favorites, toggleFavorite, addManual, favTeams, toggleFavTeam, entries, removeEntries } = useStore();
  const [quick, setQuick] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<SourceDraft>(emptySource);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const failedRef = useRef<string | undefined>(undefined);

  // Resúmenes oficiales de YouTube (con clave propia): se ven dentro de la app.
  const hl = useHighlights(match);
  const hlSources: Source[] = useMemo(
    () =>
      hl.videos.map((v) => ({
        id: `yt-${v.id}`,
        kind: 'embed',
        provider: `Resumen oficial (@${hl.handle})`,
        url: toEmbedUrl(`https://www.youtube.com/watch?v=${v.id}`),
        origin: 'Canal oficial (YouTube)',
      })),
    [hl.videos, hl.handle],
  );
  // Canal elegido en la TV para el apartado de este partido (NFL, fútbol o su competición): sale de primeras.
  const sections = useSections();
  const sec = pickForMatch(sections.map, match);
  const secSource = useMemo(() => (sec ? sourceFromPick(sec.pick, sec.section) : null), [sec?.pick, sec?.section]); // eslint-disable-line react-hooks/exhaustive-deps
  const secChannel = useMemo(() => (sec ? channelFromPick(sec.pick) : null), [sec?.pick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sus canales de repuesto (los mismos que pusiste en la tele), justo detrás
  const spares = useSpares();
  const secChain = useMemo(() => {
    if (!sec || !secSource || !secChannel) return [] as { source: Source; channel: typeof secChannel }[];
    const list = spares.map[sec.pick.channelId] ?? [];
    return [
      { source: secSource, channel: secChannel },
      ...list.map((x, i) => ({
        source: { ...sourceFromPick({ ...sec.pick, channelId: `${sec.pick.channelId}~${x.id}`, name: x.name, url: x.url }, sec.section), provider: `${x.name} (repuesto ${i + 1})` },
        channel: { ...secChannel, id: `${secChannel.id}~${x.id}`, name: x.name, url: x.url, insecure: x.insecure },
      })),
    ];
  }, [sec, secSource, secChannel, spares.map]);
  const allSources = useMemo(() => [...secChain.map((x) => x.source), ...hlSources, ...(match?.sources ?? [])], [secChain, hlSources, match]);
  const defaultSource = useMemo(() => secSource ?? hlSources[0] ?? match?.sources.find((s) => s.kind !== 'external') ?? match?.sources[0], [match, hlSources, secSource]);
  // Hasta saber si hay canal del apartado no se arranca nada (evita empezar con otra fuente y saltar)
  const source = sections.ready ? (allSources.find((s) => s.id === selectedSource) ?? defaultSource ?? null) : null;
  const chainAt = secChain.findIndex((x) => x.source.id === source?.id);
  const onSecChannel = chainAt >= 0;
  const chainChannel = chainAt >= 0 ? secChain[chainAt].channel : null;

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
  const at = allSources.findIndex((s) => s.id === source?.id);
  const rotated = [...allSources.slice(at + 1), ...allSources.slice(0, Math.max(0, at))];
  const candidates = rotated.filter((s) => !errored(s.id));
  const nextSource = candidates.find((s) => s.kind !== 'external') ?? candidates[0];
  const fav = favorites.includes(match.id);

  failedRef.current = source?.id;
  const select = (id: string) => {
    if (id === source?.id) return;
    onSelectSource(match.id, id);
    setAttempt(0);
  };

  // Enlaces propios: los que has añadido tú (a mano o importando un archivo).
  const isMine = (x: Source) => /^(Alta manual|Archivo JSON|JSON pegado)$/.test(x.origin);
  const myEntryKeys = (x: Source) =>
    entries.filter((e) => e.source?.id === x.id && ((e.originId && match.originIds.includes(e.originId)) || match.signatures.includes(entrySig(e)))).map((e) => e.key);
  const removeMine = (x: Source) => {
    removeEntries(myEntryKeys(x));
    if (x.id === source?.id && defaultSource) onSelectSource(match.id, defaultSource.id);
    setFormMsg(`Enlace «${x.provider}» quitado.`);
  };
  const quickPreview = quick.trim() ? detectLink(quick.trim()) : null;
  const quickAdd = () => {
    const url = quick.trim();
    const d = detectLink(url);
    const { entries: es, errors } = expandEntry(
      { sport: match.sport, competition: match.competition, home: match.home, away: match.away, start: match.start, originId: match.originIds[0], source: { kind: d.kind, provider: d.provider, url, lang: 'es' } },
      'Alta manual',
    );
    if (errors.length) {
      setFormMsg(errors[0].replace(/^[^:]*: /, ''));
      return;
    }
    const r = addManual(es);
    if (r.added) {
      setQuick('');
      setFormMsg('Enlace añadido a «Tus enlaces».');
      const added = es[0]?.source;
      if (added) onSelectSource(match.id, added.id);
    } else setFormMsg('Ese enlace ya estaba en este partido.');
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
    <main id="contenido" className="match-page page-enter" data-testid="match-page" data-sport={match.sport}>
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
          <CompBadge match={match} full size={22} />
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
        <div className="watch-main">
        {onSecChannel && chainChannel && !playableHere(chainChannel) ? (
          <OpenOutside key={chainChannel.id} channel={chainChannel} />
        ) : (
        <Player
          source={source}
          autoPlay={onSecChannel}
          state={source ? state(source.id) : undefined}
          online={online}
          attempt={attempt}
          hasAlternative={!!nextSource}
          onState={(s) => {
            if (!source) return;
            setPlayback(source.id, s);
            // El canal del apartado no va: a su siguiente repuesto, solo
            if (s.kind === 'error' && chainAt >= 0) {
              const next = secChain.slice(chainAt + 1).find((x) => playableHere(x.channel!));
              const failed = source.id;
              if (next) setTimeout(() => failedRef.current === failed && select(next.source.id), 700);
            }
          }}
          onTryNext={() => nextSource && select(nextSource.id)}
          onRetry={() => {
            if (source) setPlayback(source.id, { kind: 'loading' });
            setAttempt((a) => a + 1);
          }}
        />
        )}

        {hl.status !== 'off' && (
          <section className="highlights" aria-labelledby="resumenes-titulo" data-testid="highlights">
            <h2 id="resumenes-titulo">
              Resúmenes oficiales
              <span>{hl.handle ? `Canal @${hl.handle} en YouTube` : ''}</span>
            </h2>
            {hl.status === 'nokey' ? (
              <p className="hl-empty">
                Para verlos aquí, añade tu clave gratuita de YouTube en{' '}
                <a href={hrefFor({ name: 'catalog', tab: 'ajustes' })}>Catálogo → Ajustes</a>. Mientras tanto, «Resumen en YouTube» abre la búsqueda en el canal oficial.
              </p>
            ) : hl.status === 'loading' ? (
              <div className="hl-strip" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="hl-card skeleton" />
                ))}
              </div>
            ) : hl.status === 'error' ? (
              <p className="hl-empty">No se pudieron buscar los resúmenes ({hl.error}). Revisa la clave en Ajustes.</p>
            ) : hl.videos.length === 0 ? (
              <p className="hl-empty">El canal @{hl.handle} aún no ha publicado un resumen de este partido. Suele tardar unas horas.</p>
            ) : (
              <div className="hl-strip">
                {hl.videos.map((v, i) => (
                  <button
                    key={v.id}
                    type="button"
                    className="hl-card"
                    aria-pressed={source?.id === `yt-${v.id}`}
                    onClick={() => select(`yt-${v.id}`)}
                    style={{ ['--i' as string]: i }}
                  >
                    <span className="hl-thumb">
                      <img decoding="async" src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                      <span className="hl-play" aria-hidden="true">
                        <IconPlay />
                      </span>
                    </span>
                    <span className="hl-title">{v.title}</span>
                    <span className="hl-meta num">{fmtDay(v.published)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        </div>

        <aside className="sources" aria-labelledby="fuentes-titulo">
          <h2 id="fuentes-titulo">
            Fuentes <span className="num">{match.sources.length}</span>
          </h2>
          <div data-testid="source-list" className="source-groups">
            {sec && secSource && (
              <section className="source-group" data-section-channel data-testid="section-channel">
                <h3>
                  Tu canal de {sectionLabel(sec.section)}
                  <a className="linkish" href={hrefFor({ name: 'tv' })}>
                    Cambiar
                  </a>
                </h3>
                <ul className="source-list">
                  <li className="source-item">
                    <button type="button" className="source-btn" aria-pressed={chainAt === 0} onClick={() => select(secSource.id)} data-source={secSource.id}>
                      <span className="kind-icon">
                        <KindIcon kind="video" />
                      </span>
                      <span>
                        <strong>{sec.pick.name}</strong>
                        <span className="line">
                          <span>Canal de tu lista</span>
                          {sec.pick.listName && <span>{sec.pick.listName}</span>}
                          {secChannel && !playableHere(secChannel) && <span>se abre fuera (http)</span>}
                        </span>
                        <StateLine state={playback[secSource.id]} kind="video" />
                      </span>
                    </button>
                  </li>
                  {secChain.slice(1).map(({ source: x }) => (
                    <li key={x.id} className="source-item">
                      <button type="button" className="source-btn" aria-pressed={x.id === source?.id} onClick={() => select(x.id)} data-source={x.id}>
                        <span className="kind-icon">
                          <KindIcon kind="video" />
                        </span>
                        <span>
                          <strong>{x.provider}</strong>
                          <span className="line">
                            <span>Repuesto</span>
                          </span>
                          <StateLine state={playback[x.id]} kind="video" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {[
              ['Oficiales y datos', match.sources.filter((x) => !isMine(x))],
              ['Tus enlaces', match.sources.filter(isMine)],
            ].map(([title, list]) => {
              const items = list as Source[];
              const mine = title === 'Tus enlaces';
              if (!mine && items.length === 0) return null;
              return (
                <section key={title as string} className="source-group" data-mine={mine || undefined}>
                  <h3>
                    {title as string}
                    {mine && <span className="num">{items.length}</span>}
                  </h3>
                  {items.length === 0 ? (
                    <p className="note empty-mine">Aún no has añadido enlaces a este partido. Pega uno abajo.</p>
                  ) : (
                    <ul className="source-list">
                      {items.map((s) => (
                        <li key={s.id} className="source-item">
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
                          {mine && (
                            <button type="button" className="remove-link" onClick={() => removeMine(s)} aria-label={`Quitar ${s.provider}`} title="Quitar enlace">
                              <IconClose />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          <form
            className="quick-link"
            onSubmit={(e) => {
              e.preventDefault();
              quickAdd();
            }}
          >
            <label htmlFor="enlace-rapido" className="sr-only">
              Enlace para este partido
            </label>
            <div className="quick-row">
              <input
                id="enlace-rapido"
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="Pega un enlace (https://…)"
                data-testid="quick-link"
              />
              {'clipboard' in navigator && 'readText' in navigator.clipboard && (
                <button
                  type="button"
                  className="small-btn"
                  onClick={async () => {
                    try {
                      setQuick((await navigator.clipboard.readText()).trim());
                    } catch {
                      setFormMsg('El navegador no deja leer el portapapeles: pégalo a mano.');
                    }
                  }}
                >
                  Pegar
                </button>
              )}
              <button type="submit" className="small-btn primary" disabled={!quick.trim()} aria-label="Añadir enlace">
                <IconPlus width={14} height={14} /> Añadir
              </button>
            </div>
            {quick.trim() && quickPreview && (
              <p className="note quick-preview">
                Se añadirá como <strong>{KIND_LABEL[quickPreview.kind]}</strong> con el nombre <strong>{quickPreview.provider}</strong>.
              </p>
            )}
            <button type="button" className="linkish" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              {adding ? 'Menos opciones' : 'Más opciones (nombre, tipo e idioma)'}
            </button>
          </form>
          {adding && (
            <form
              className="add-source"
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
            </form>
          )}
          {formMsg && (
            <p className="note" role="status">
              {formMsg}
            </p>
          )}
          <p className="note">Tus enlaces se guardan solo en este navegador. Tele90 no muestra anuncios; lo que veas en webs de terceros depende de cada una.</p>
        </aside>
      </div>
    </main>
  );
}
