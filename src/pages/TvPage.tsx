import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { IconCalendar, IconExternal, IconLibrary, IconStar, IconTv, IconUpload } from '../components/icons';
import { Player } from '../components/Player';
import { fmtHour, looksXmltv, nowNext, openText, useGuides, type Guide, type Prog } from '../lib/epg';
import { externalOpeners, groupName, looksM3U, playableHere, singleM3U, useTv, type Channel, type Playlist } from '../lib/iptv';
import { DEFAULT_PROFILE, exportProfile, readBackup, useProfiles, writeBackup, type Profile } from '../lib/profiles';
import { useStore } from '../lib/store';
import type { PlaybackState, Source } from '../lib/types';
import { guessFormat } from '../lib/url';
import { CompLogo } from '../components/SubNav';
import { cloudLink, joinCloud, useCloud } from '../lib/cloud';
import { spareFromChannel, spareFromUrl, suggestions, useSpares, type Spare } from '../lib/spares';
import { pickFromChannel, SECTIONS, useSections, type SectionMap, type SectionPick } from '../lib/sections';

const lastKey = (pid: string) => (pid === DEFAULT_PROFILE ? 'tele90:tv-ultimo' : `tele90:tv-ultimo:${pid}`);
const readLast = (pid: string): { list?: string; channel?: string } => {
  try {
    return JSON.parse(localStorage.getItem(lastKey(pid)) ?? '{}');
  } catch {
    return {};
  }
};

/** Panel para emisiones http: el navegador no las reproduce dentro de una web https. */
export function OpenOutside({ channel }: { channel: Channel }) {
  const { vlc, android, ios } = externalOpeners(channel);
  const [copied, setCopied] = useState(false);
  const download = () => {
    const blob = new Blob([singleM3U(channel)], { type: 'audio/x-mpegurl' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${channel.name.replace(/[^\w\- ]+/g, '').trim() || 'canal'}.m3u`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="player-shell">
      <div className="player-frame">
        <div className="player-overlay" data-testid="tv-outside">
          <div className="inner">
            <IconExternal className="icon" />
            <h3>Este canal va por http</h3>
            <p>El navegador no deja verlo dentro de una web https. Ábrelo fuera:</p>
            <div className="actions">
              {vlc && (
                <a className="cta" href={vlc}>
                  <IconTv />
                  Abrir en VLC
                </a>
              )}
              {!android && !ios && (
                <button type="button" className="cta" onClick={download}>
                  <IconTv />
                  Descargar para VLC
                </button>
              )}
              <a className="ghost" href={channel.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                <IconExternal />
                Abrir en otra pestaña
              </a>
              <button
                type="button"
                className="ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(channel.url);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  } catch {
                    /* sin portapapeles */
                  }
                }}
              >
                {copied ? 'Copiado' : 'Copiar enlace'}
              </button>
            </div>
            <p className="note">Si abres Tele90 desde una dirección http (por ejemplo, en tu ordenador), estos canales se ven aquí dentro.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

type Ingest = { kind: 'list'; list: Playlist } | { kind: 'guide'; guide: Guide };

const MB = (n: number) => `${(n / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;

/** Acceso rápido a VLC para cualquier canal (por si en el navegador sale en negro). */
function QuickOutside({ channel, failed }: { channel: Channel; failed: boolean }) {
  const { vlc, android, ios } = externalOpeners(channel);
  const download = () => {
    const blob = new Blob([singleM3U(channel)], { type: 'audio/x-mpegurl' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${channel.name.replace(/[^\w\- ]+/g, '').trim() || 'canal'}.m3u`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="tv-quick" data-failed={failed || undefined} data-testid="tv-quick">
      <span>{failed ? '¿No se ve aquí? En VLC casi siempre va:' : '¿Se queda en negro?'}</span>
      {vlc && (
        <a className="small-btn" href={vlc}>
          Abrir en VLC
        </a>
      )}
      {!android && !ios && (
        <button type="button" className="small-btn" onClick={download}>
          Descargar para VLC
        </button>
      )}
    </div>
  );
}

function AddList({
  onList,
  onGuide,
  status,
  suggestions = [],
  onWatch,
  onSections,
}: {
  onList: (name: string, text: string, url?: string) => Playlist;
  onGuide: (src: string | File, name: string, progress: (p: { bytes: number }) => void, chunks: AsyncIterable<string>) => Promise<Guide>;
  status?: (r: Ingest) => string;
  suggestions?: { name: string; url: string }[];
  onWatch?: () => void;
  onSections?: () => void;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; href?: string; watch?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Lee una dirección o archivo y decide si es una lista M3U o una guía XMLTV. */
  const ingest = async (src: string | File, label: string) => {
    setBusy('Leyendo…');
    setMsg(null);
    try {
      const it = await openText(src);
      const buffered: string[] = [];
      let head = '';
      while (head.length < 4096) {
        const r = await it.next();
        if (r.done) break;
        buffered.push(r.value);
        head += r.value;
      }
      const replay = (async function* () {
        yield* buffered;
        yield* it;
      })();
      let result: Ingest;
      if (looksXmltv(head)) {
        const guide = await onGuide(src, label, (p) => setBusy(`Guía: ${MB(p.bytes)} leídos…`), replay);
        result = { kind: 'guide', guide };
      } else if (looksM3U(head)) {
        let text = '';
        for await (const c of replay) {
          text += c;
          if (text.length > 40_000_000) throw new Error('La lista supera 40 MB.');
        }
        result = { kind: 'list', list: onList(label, text, typeof src === 'string' ? src : undefined) };
      } else {
        throw new Error('Eso no parece una lista M3U ni una guía de programación XMLTV.');
      }
      // Solo se vacía si no has escrito otra cosa mientras se leía
      if (typeof src === 'string') setUrl((u) => (u.trim() === src ? '' : u));
      setName((n) => (n.trim() === label ? '' : n));
      setMsg({ ok: true, text: status?.(result) ?? 'Hecho.', watch: result.kind === 'list' && result.list.channels.length > 0 });
    } catch (e) {
      const blocked = (e as { blocked?: string }).blocked;
      setMsg({ ok: false, text: (e as Error).message, href: blocked });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="panel tv-add" aria-labelledby="tv-add-titulo">
      <h2 id="tv-add-titulo">Añadir canales o guía</h2>
      <p>
        Listas M3U (el formato de VLC o Kodi) o guías de programación XMLTV (.xml o .xml.gz), por dirección o desde un archivo. La guía se lee a trozos, así que da igual que
        pese mucho: se queda con lo que echan desde hace un rato hasta pasado mañana.
      </p>
      <form
        className="tv-form"
        onSubmit={(e) => {
          e.preventDefault();
          const u = url.trim();
          if (u) ingest(u, name.trim() || (looksGuideUrl(u) ? '' : 'Mi lista'));
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre (opcional)" maxLength={60} aria-label="Nombre de la lista" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Dirección (.m3u, .xml, .xml.gz)" inputMode="url" spellCheck={false} aria-label="Dirección de la lista" data-testid="tv-url" />
        <button type="submit" className="small-btn primary" disabled={!!busy || !url.trim()}>
          {busy ?? 'Añadir lista'}
        </button>
        <input
          ref={fileRef}
          type="file"
          className="sr-only"
          data-testid="tv-file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) await ingest(f, name.trim() || f.name.replace(/\.(m3u8?|txt|xml|gz)$/gi, ''));
          }}
        />
        <button type="button" className="small-btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          <IconUpload width={14} height={14} /> Desde archivo
        </button>
      </form>
      {suggestions.length > 0 && (
        <div className="tv-suggested">
          <span>Guías de programación listas para cargar:</span>
          {suggestions.map((g) => (
            <button key={g.url} type="button" className="chip" disabled={!!busy} onClick={() => ingest(g.url, g.name)}>
              + {g.name}
            </button>
          ))}
        </div>
      )}
      {msg && (
        <p className={msg.ok ? 'field-ok' : 'field-error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
          {msg.watch && onWatch && (
            <button type="button" className="small-btn primary tv-watch" onClick={onWatch}>
              Ver canales
            </button>
          )}
          {msg.watch && onSections && (
            <button type="button" className="small-btn tv-watch" onClick={onSections} data-testid="tv-go-sections">
              Elegir canal por apartado
            </button>
          )}
          {msg.href && (
            <span className="tv-blocked-help">
              Truco: <a href={msg.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">abre la dirección</a>, se descargará un archivo (a veces se llama
              «get.php» o no tiene extensión) y súbelo con «Desde archivo». Se lee igual.
            </span>
          )}
        </p>
      )}
    </section>
  );
}

const looksGuideUrl = (u: string) => /\.xml(\.gz)?(\?|$)|epg|guia|guide/i.test(u);

/** Guías públicas de dobleM (solo programación, sin emisiones). */
const DOBLEM = 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/';
const SUGGESTED_GUIDES = [
  { name: 'dobleM España (con pósters)', url: DOBLEM + 'guiatv_sincolor.xml.gz' },
  { name: 'dobleM España (imágenes fanart)', url: DOBLEM + 'guiafanart_sincolor.xml.gz' },
];

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Qué canal sale de primeras en cada apartado (NFL, fútbol, LaLiga…). */
function SectionsPanel({ lists, map, onSet, current, currentList }: { lists: Playlist[]; map: SectionMap; onSet: (section: string, pick: SectionPick | null) => void; current?: Channel; currentList?: Playlist }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const all = useMemo(() => lists.flatMap((l) => l.channels.map((c) => ({ c, l }))), [lists]);
  const results = useMemo(() => {
    const k = norm(q.trim());
    if (!k) return [];
    return all.filter((x) => norm(x.c.name).includes(k)).slice(0, 12);
  }, [all, q]);
  const choose = (section: string, c: Channel, l?: Playlist) => {
    onSet(section, pickFromChannel(c, l?.name));
    setEditing(null);
    setQ('');
  };
  return (
    <section className="panel tv-sections" id="tv-apartados" aria-labelledby="tv-apartados-titulo" data-testid="tv-sections">
      <h2 id="tv-apartados-titulo">Canal de inicio por apartado</h2>
      <p>
        Elige un canal de tus listas para cada apartado. Al abrir cualquier partido de ese apartado (las teles de la portada o la agenda), arranca con ese canal. El de una
        competición manda sobre el de «Fútbol (todo)».
      </p>
      {!all.length ? (
        <p className="note">Añade primero una lista de canales.</p>
      ) : (
        <ul className="tv-sec-list">
          {SECTIONS.map((sec) => {
            const pick = map[sec.id];
            const inherited = !pick && sec.parent ? map[sec.parent] : undefined;
            const open = editing === sec.id;
            return (
              <li key={sec.id} className="tv-sec-row" data-child={sec.parent ? true : undefined} data-set={pick ? true : undefined} data-section={sec.id} style={{ ['--accent' as string]: sec.accent }}>
                <div className="tv-sec-main">
                  <strong className="tv-sec-label">
                    {sec.logo ? <CompLogo id={sec.logo} size={26} /> : <span className="tv-sec-dot" aria-hidden="true" />}
                    {sec.label}
                  </strong>
                  <span className="tv-sec-pick">
                    {pick ? (
                      <>
                        <span className="tv-ch-logo">{pick.logo ? <img decoding="async" src={pick.logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                        <span>
                          <b>{pick.name}</b>
                          {pick.listName && <em>{pick.listName}</em>}
                        </span>
                      </>
                    ) : inherited ? (
                      <em>Usa el de Fútbol: {inherited.name}</em>
                    ) : (
                      <em>Sin canal: se usan las fuentes del partido</em>
                    )}
                  </span>
                  <span className="btns">
                    <button
                      type="button"
                      className="small-btn"
                      aria-expanded={open}
                      onClick={() => {
                        setEditing(open ? null : sec.id);
                        setQ('');
                      }}
                    >
                      {open ? 'Cerrar' : pick ? 'Cambiar' : 'Elegir'}
                    </button>
                    {pick && (
                      <button type="button" className="small-btn" onClick={() => onSet(sec.id, null)} aria-label={`Quitar el canal de ${sec.label}`}>
                        Quitar
                      </button>
                    )}
                  </span>
                </div>
                {open && (
                  <div className="tv-sec-edit">
                    {current && (
                      <button type="button" className="small-btn primary" onClick={() => choose(sec.id, current, currentList)}>
                        Usar el que estoy viendo: {current.name}
                      </button>
                    )}
                    <input className="tv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar canal en tus listas (p. ej. La 1)" aria-label={`Buscar canal para ${sec.label}`} autoFocus data-testid="tv-sec-search" />
                    {q.trim() && (
                      <ul className="tv-sec-results">
                        {results.length === 0 ? (
                          <li className="note">Ningún canal se llama así.</li>
                        ) : (
                          results.map(({ c, l }) => (
                            <li key={l.id + c.id}>
                              <button type="button" className="tv-sec-result" onClick={() => choose(sec.id, c, l)}>
                                <span className="tv-ch-logo">{c.logo ? <img decoding="async" src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                                <span>
                                  <b>{c.name}</b>
                                  <em>
                                    {l.name}
                                    {c.insecure ? ' · http' : ''}
                                  </em>
                                </span>
                              </button>
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const STEP = 120;

/** Una fila de la guía de canales. Memorizada: al cambiar de canal solo se repintan las dos que cambian. */
const ChannelRow = memo(function ChannelRow({
  c,
  n,
  on,
  failed,
  fav,
  now,
  spares,
  onTune,
  onFav,
}: {
  c: Channel;
  n: number;
  on: boolean;
  failed: boolean;
  fav: boolean;
  now?: string;
  spares: number;
  onTune: (c: Channel) => void;
  onFav: (id: string) => void;
}) {
  const outside = !playableHere(c);
  return (
    <div className="tv-ch" data-channel={c.id} data-on={on || undefined} data-failed={failed || undefined} data-outside={outside || undefined}>
      <button type="button" className="tv-ch-main" onClick={() => onTune(c)} aria-current={on ? 'true' : undefined}>
        <span className="tv-ch-num num">{String(n).padStart(3, '0')}</span>
        <span className="tv-ch-logo">{c.logo ? <img src={c.logo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
        <span className="tv-ch-name">
          <strong>{c.name}</strong>
          <span>
            {c.groups.map(groupName).join(', ')}
            {c.quality ? `, ${c.quality}` : ''}
            {outside ? ', se abre fuera (http)' : ''}
            {failed ? ', no disponible' : ''}
            {spares ? `, ${spares} de repuesto` : ''}
          </span>
          {now && (
            <span className="tv-ch-epg">
              <b>Ahora</b> {now}
            </span>
          )}
        </span>
      </button>
      <button type="button" className="follow" aria-pressed={fav} onClick={() => onFav(c.id)} aria-label={fav ? `Quitar ${c.name} de favoritos` : `Añadir ${c.name} a favoritos`}>
        <IconStar filled={fav} />
      </button>
    </div>
  );
});

/** Canales de repuesto del canal sintonizado: se prueban solos, en orden, si no va. */
function SparesPanel({
  channel,
  lists,
  spares,
  onAdd,
  onRemove,
  onMove,
  onTry,
  active,
}: {
  channel: Channel;
  lists: Playlist[];
  spares: Spare[];
  onAdd: (s: Spare) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onTry: (index: number) => void;
  active: number;
}) {
  const [q, setQ] = useState('');
  const [url, setUrl] = useState('');
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sug = useMemo(() => suggestions(channel, lists, spares), [channel, lists, spares]);
  const results = useMemo(() => {
    const k = norm(q.trim());
    if (!k) return [];
    const taken = new Set([channel.url, ...spares.map((x) => x.url)]);
    return lists.flatMap((l) => l.channels.filter((c) => !taken.has(c.url) && norm(c.name).includes(k)).map((c) => ({ c, l }))).slice(0, 10);
  }, [q, lists, channel, spares]);
  return (
    <section className="tv-spares" data-testid="tv-spares" data-has={spares.length > 0 || undefined}>
      <div className="tv-spares-head">
        <span>
          <strong>Canales de repuesto</strong> de {channel.name}
          <em>{spares.length ? 'Si no va, se prueban solos en este orden.' : 'Si este canal se cae, salta solo al siguiente que pongas aquí.'}</em>
        </span>
        <button type="button" className="small-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="tv-spares-add">
          {open ? 'Cerrar' : '+ Añadir'}
        </button>
      </div>
      {spares.length > 0 && (
        <ol className="tv-spare-list">
          {spares.map((x, i) => (
            <li key={x.id} data-on={active === i + 1 || undefined}>
              <span className="tv-spare-n num">{i + 1}</span>
              <span className="tv-spare-name">
                <b>{x.name}</b>
                <em>
                  {x.listName ?? new URL(x.url).hostname}
                  {x.insecure ? ' · http' : ''}
                </em>
              </span>
              <button type="button" className="tv-mini" onClick={() => onTry(i + 1)} aria-label={`Probar ${x.name}`} title="Probar ahora">
                ▶
              </button>
              <button type="button" className="tv-mini" onClick={() => onMove(x.id, -1)} disabled={i === 0} aria-label="Subir">
                ▲
              </button>
              <button type="button" className="tv-mini" onClick={() => onMove(x.id, 1)} disabled={i === spares.length - 1} aria-label="Bajar">
                ▼
              </button>
              <button type="button" className="tv-mini" onClick={() => onRemove(x.id)} aria-label={`Quitar ${x.name}`}>
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}
      {sug.length > 0 && (
        <div className="tv-spare-sug">
          <span>El mismo canal en tus listas:</span>
          {sug.map(({ channel: c, list: l }) => (
            <button key={l.id + c.id} type="button" className="chip" onClick={() => onAdd(spareFromChannel(c, l.name))} data-testid="tv-spare-sug">
              + {c.name} <em>({l.name})</em>
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="tv-spare-add">
          <input className="tv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar otro canal en tus listas" aria-label="Buscar canal de repuesto" autoFocus data-testid="tv-spare-search" />
          {results.length > 0 && (
            <ul className="tv-sec-results">
              {results.map(({ c, l }) => (
                <li key={l.id + c.id}>
                  <button
                    type="button"
                    className="tv-sec-result"
                    onClick={() => {
                      onAdd(spareFromChannel(c, l.name));
                      setQ('');
                    }}
                  >
                    <span className="tv-ch-logo">{c.logo ? <img decoding="async" src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                    <span>
                      <b>{c.name}</b>
                      <em>{l.name}</em>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="tv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const sp = spareFromUrl(url, channel.name + ' (alternativa)');
              if (!sp) {
                setErr('Esa dirección no vale: tiene que empezar por http:// o https://');
                return;
              }
              onAdd(sp);
              setUrl('');
              setErr(null);
            }}
          >
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="…o pega una dirección (.m3u8, .ts)" inputMode="url" spellCheck={false} aria-label="Dirección de repuesto" data-testid="tv-spare-url" />
            <button type="submit" className="small-btn primary" disabled={!url.trim()}>
              Añadir
            </button>
          </form>
          {err && <p className="field-error">{err}</p>}
        </div>
      )}
    </section>
  );
}

/** Fijar el canal sintonizado como canal de inicio de uno o varios apartados. */
function PinToSections({ channel, list, map, onSet }: { channel: Channel; list?: Playlist; map: SectionMap; onSet: (section: string, pick: SectionPick | null) => void }) {
  return (
    <div className="tv-pin" data-testid="tv-pin">
      <span>
        Que <strong>{channel.name}</strong> salga de inicio en:
      </span>
      <div className="tv-pin-chips">
        {SECTIONS.map((sec) => {
          const on = map[sec.id]?.channelId === channel.id;
          return (
            <button
              key={sec.id}
              type="button"
              className="chip sec-chip"
              aria-pressed={on}
              onClick={() => onSet(sec.id, on ? null : pickFromChannel(channel, list?.name))}
              data-section={sec.id}
              style={{ ['--accent' as string]: sec.accent }}
            >
              {sec.logo && <CompLogo id={sec.logo} size={18} />}
              {sec.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type GuideRow = { key: string; id: string; name: string; icon?: string; progs: Prog[] };

/** Color estable por tipo de programa (deportes, cine, noticias…). */
const GENRE: [RegExp, string][] = [
  [/deport|sport|fútbol|futbol|f[uú]tbol|baloncesto|nfl|liga|tenis|motor/i, '#2ecc71'],
  [/cine|pel[ií]cula|movie|film/i, '#c77dff'],
  [/noticia|news|informativo|telediario/i, '#3fb6ff'],
  [/serie|series|drama|comedia/i, '#ff8fc7'],
  [/infantil|kids|niños|animaci/i, '#ffd25a'],
  [/document|naturaleza|ciencia|historia/i, '#5ee0c8'],
  [/música|musica|music|concierto/i, '#ff8a4c'],
  [/entreten|concurso|reality|magaz|show/i, '#ffb000'],
];
const genreColor = (p: Prog) => GENRE.find(([re]) => re.test(`${p.c ?? ''} ${p.st ?? ''}`))?.[1] ?? '#8a8f98';

const PPM = 4; // píxeles por minuto
const SPAN = 5 * 60; // minutos visibles

/** Parrilla: canales en filas, horas en columnas y una línea en «ahora». */
function GuideGrid({ rows, now, mine, onWatch }: { rows: GuideRow[]; now: number; mine: Map<Prog[], Channel>; onWatch: (c: Channel) => void }) {
  const [offset, setOffset] = useState(0); // en medias horas
  const [sel, setSel] = useState<{ row: GuideRow; p: Prog } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const start = Math.floor(now / 1_800_000) * 1_800_000 - 1_800_000 + offset * 1_800_000;
  const end = start + SPAN * 60_000;
  const width = SPAN * PPM;
  const x = (t: number) => ((Math.min(Math.max(t, start), end) - start) / 60_000) * PPM;
  const marks = Array.from({ length: SPAN / 30 + 1 }, (_, i) => start + i * 1_800_000);
  const nowX = now >= start && now <= end ? x(now) : null;
  useEffect(() => {
    // Al abrir, que el «ahora» quede a la vista
    const el = scroller.current;
    if (el && nowX !== null) el.scrollLeft = Math.max(0, nowX - 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset]);
  return (
    <div className="grid-guide" data-testid="tv-grid">
      <div className="grid-nav">
        <button type="button" className="small-btn" onClick={() => setOffset((o) => o - 4)} aria-label="Dos horas antes">
          ◀ Antes
        </button>
        <button type="button" className="small-btn primary" onClick={() => setOffset(0)} disabled={offset === 0}>
          Ahora
        </button>
        <button type="button" className="small-btn" onClick={() => setOffset((o) => Math.min(60, o + 4))} aria-label="Dos horas después">
          Después ▶
        </button>
        <span className="grid-legend" aria-hidden="true">
          {[
            ['Deportes', '#2ecc71'],
            ['Cine', '#c77dff'],
            ['Noticias', '#3fb6ff'],
            ['Series', '#ff8fc7'],
            ['Otros', '#8a8f98'],
          ].map(([l, c]) => (
            <span key={l} style={{ ['--g' as string]: c }}>
              {l}
            </span>
          ))}
        </span>
      </div>
      <div className="grid-scroll" ref={scroller}>
        <div className="grid-inner" style={{ ['--w' as string]: `${width}px` }}>
          <div className="grid-times">
            <span className="grid-corner" />
            <div className="grid-axis" style={{ width }}>
              {marks.map((m) => (
                <span key={m} style={{ left: x(m) }} className="num">
                  {fmtHour(m)}
                </span>
              ))}
            </div>
          </div>
          {rows.map((r) => {
            const ch = mine.get(r.progs);
            const visible = r.progs.filter((p) => p.e > start && p.s < end);
            return (
              <div className="grid-row" key={r.key} data-mine={ch ? true : undefined}>
                <button type="button" className="grid-ch" onClick={() => ch && onWatch(ch)} disabled={!ch} title={ch ? `Ver ${r.name}` : 'Solo guía: añade una lista que lo tenga'}>
                  <span className="tv-ch-logo">{r.icon ? <img decoding="async" src={r.icon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                  <span className="grid-ch-name">{r.name}</span>
                  {ch && <span className="grid-play" aria-hidden="true">▶</span>}
                </button>
                <div className="grid-track" style={{ width }}>
                  {visible.map((p) => {
                    const left = x(p.s);
                    const w = Math.max(2, x(p.e) - left);
                    const live = p.s <= now && p.e > now;
                    const pct = live ? ((now - p.s) / (p.e - p.s)) * 100 : 0;
                    return (
                      <button
                        type="button"
                        key={p.s}
                        className="grid-prog"
                        data-live={live || undefined}
                        data-past={p.e <= now || undefined}
                        data-sel={sel?.p === p || undefined}
                        style={{ left, width: w, ['--g' as string]: genreColor(p), ['--pct' as string]: `${pct}%` }}
                        onClick={() => setSel(sel?.p === p ? null : { row: r, p })}
                        title={`${fmtHour(p.s)} ${p.t}`}
                      >
                        <strong>{p.t}</strong>
                        {w > 70 && <span className="num">{fmtHour(p.s)}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {nowX !== null && <span className="grid-now" style={{ left: `calc(var(--chw) + ${nowX}px)` }} aria-hidden="true" />}
        </div>
      </div>
      {sel && (
        <div className="grid-detail" style={{ ['--g' as string]: genreColor(sel.p) }} data-testid="tv-grid-detail">
          {sel.p.i && <img decoding="async" className="tv-full-poster" src={sel.p.i} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />}
          <div>
            <span className="tv-epg-tag">{sel.row.name}</span>
            <strong>{sel.p.t}</strong>
            <span className="tv-epg-time num">
              {fmtHour(sel.p.s)} – {fmtHour(sel.p.e)}
              {sel.p.c ? ` · ${sel.p.c}` : ''}
            </span>
            {sel.p.st && <span className="tv-epg-time">{sel.p.st}</span>}
            {sel.p.d && <p>{sel.p.d}</p>}
            {mine.get(sel.row.progs) ? (
              <button type="button" className="small-btn primary" onClick={() => onWatch(mine.get(sel.row.progs)!)}>
                Ver {sel.row.name}
              </button>
            ) : (
              <span className="tv-full-nostream">Solo guía</span>
            )}
          </div>
          <button type="button" className="icon-btn round grid-close" onClick={() => setSel(null)} aria-label="Cerrar">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

/** Toda la programación: cada canal de las guías, esté o no en tus listas. */
function FullGuide({ rows, now, mine, onWatch }: { rows: GuideRow[]; now: number; mine: Map<Prog[], Channel>; onWatch: (c: Channel) => void }) {
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(80);
  const [view, setView] = useState<'parrilla' | 'lista'>('parrilla');
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter((r) => (!only || mine.has(r.progs)) && (!k || r.name.toLowerCase().includes(k) || nowNext(r.progs, now).now?.t.toLowerCase().includes(k)));
  }, [rows, q, only, mine, now]);
  return (
    <section className="panel tv-full" aria-labelledby="tv-full-titulo" data-testid="tv-full">
      <div className="tv-full-head">
        <h2 id="tv-full-titulo">Programación</h2>
        <span className="sub">
          {rows.length} canales en tus guías · {rows.filter((r) => mine.has(r.progs)).length} los puedes ver con tus listas
        </span>
      </div>
      <div className="tv-full-tools">
        <input className="tv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar canal o programa" aria-label="Buscar en la programación" data-testid="tv-full-search" />
        <button type="button" className="chip" aria-pressed={only} onClick={() => setOnly((v) => !v)}>
          Solo los que puedo ver
        </button>
        <span className="view-switch" role="group" aria-label="Vista">
          <button type="button" aria-pressed={view === 'parrilla'} onClick={() => setView('parrilla')} data-testid="tv-view-grid">
            ▦ Parrilla
          </button>
          <button type="button" aria-pressed={view === 'lista'} onClick={() => setView('lista')} data-testid="tv-view-list">
            ☰ Lista
          </button>
        </span>
      </div>
      {shown.length > 0 && view === 'parrilla' ? (
        <GuideGrid rows={shown.slice(0, limit)} now={now} mine={mine} onWatch={onWatch} />
      ) : shown.length === 0 ? (
        <p className="agenda-empty">Nada coincide.</p>
      ) : (
        <ul className="tv-full-list">
          {shown.slice(0, limit).map((r) => {
            const { now: cur, next, later } = nowNext(r.progs, now);
            const ch = mine.get(r.progs);
            const pct = cur ? Math.min(100, Math.max(0, ((now - cur.s) / (cur.e - cur.s)) * 100)) : 0;
            const expanded = open === r.key;
            return (
              <li key={r.key} className="tv-full-row" data-open={expanded || undefined} data-mine={ch ? true : undefined}>
                <button type="button" className="tv-full-main" onClick={() => setOpen(expanded ? null : r.key)} aria-expanded={expanded}>
                  <span className="tv-ch-logo">{r.icon ? <img decoding="async" src={r.icon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                  <span className="tv-full-name">
                    <strong>{r.name}</strong>
                    {cur ? (
                      <span>
                        <b className="num">{fmtHour(cur.s)}</b> {cur.t}
                      </span>
                    ) : (
                      <span>Sin emisión ahora</span>
                    )}
                    <span className="tv-epg-bar" aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="tv-full-next">
                    {next && (
                      <>
                        <b className="num">{fmtHour(next.s)}</b> {next.t}
                      </>
                    )}
                  </span>
                </button>
                {ch ? (
                  <button type="button" className="small-btn primary" onClick={() => onWatch(ch)}>
                    Ver
                  </button>
                ) : (
                  <span className="tv-full-nostream" title="Esta guía solo trae la programación. Para verlo, añade una lista que tenga este canal.">
                    Solo guía
                  </span>
                )}
                {expanded && (
                  <div className="tv-full-detail">
                    {cur?.i && <img decoding="async" className="tv-full-poster" src={cur.i} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                    <div>
                      {cur && (
                        <>
                          <strong>{cur.t}</strong>
                          {cur.st && <span className="tv-epg-time">{cur.st}</span>}
                          {cur.d && <p>{cur.d}</p>}
                        </>
                      )}
                      <ol className="tv-epg-next">
                        {[next, ...later].filter(Boolean).map((p) => (
                          <li key={p!.s}>
                            <span className="num">{fmtHour(p!.s)}</span>
                            <span>{p!.t}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > limit && (
        <button type="button" className="small-btn tv-full-more" onClick={() => setLimit((l) => l + 120)}>
          Ver más canales ({shown.length - limit})
        </button>
      )}
    </section>
  );
}

/** Lo que echan ahora y después en el canal sintonizado. */
function EpgNow({ progs, now }: { progs: Prog[] | undefined; now: number }) {
  const { now: cur, next, later } = nowNext(progs, now);
  if (!progs) return null;
  if (!cur && !next) return <p className="note">La guía de este canal no tiene programas para estas horas.</p>;
  const pct = cur ? Math.min(100, Math.max(0, ((now - cur.s) / (cur.e - cur.s)) * 100)) : 0;
  return (
    <section className="tv-epg" aria-label="Programación" data-testid="tv-epg">
      {cur && (
        <div className="tv-epg-now" data-poster={cur.i ? true : undefined}>
          {cur.i ? (
            <img decoding="async" className="tv-epg-poster" src={cur.i} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />
          ) : (
            <span className="tv-epg-tag">Ahora</span>
          )}
          <div>
            {cur.i && <span className="tv-epg-tag">Ahora</span>}
            <strong>{cur.t}</strong>
            {cur.st && <span className="tv-epg-time">{cur.st}</span>}
            <span className="tv-epg-time num">
              {fmtHour(cur.s)} – {fmtHour(cur.e)}
              {cur.c ? ` · ${cur.c}` : ''} · quedan {Math.max(1, Math.round((cur.e - now) / 60_000))} min
            </span>
            <span className="tv-epg-bar" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </span>
            {cur.d && <p>{cur.d}</p>}
          </div>
        </div>
      )}
      {next && (
        <ol className="tv-epg-next">
          {[next, ...later].map((p) => (
            <li key={p.s}>
              <span className="num">{fmtHour(p.s)}</span>
              <span>{p.t}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* ───────────── Mando: iconos ───────────── */
const I = {
  reload: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  full: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  exitFull: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  sound: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10v4h4l5 4V6L8 10H4z" fill="currentColor" />
      <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  mute: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10v4h4l5 4V6L8 10H4z" fill="currentColor" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5l11 7-11 7z" fill="currentColor" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
    </svg>
  ),
};

type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type FsVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
const fsElement = () => document.fullscreenElement ?? (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement ?? null;

/* ───────────── Perfiles ───────────── */
function ProfileSwitch({ profiles, profile, onSelect, onCreate, onManage }: { profiles: Profile[]; profile?: Profile; onSelect: (id: string) => void; onCreate: (name: string) => void; onManage: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    addEventListener('pointerdown', close);
    return () => removeEventListener('pointerdown', close);
  }, [open]);
  if (!profile) return null;
  return (
    <div className="tv-prof" ref={ref}>
      <button type="button" className="tv-prof-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="tv-profile">
        <span className="tv-avatar" style={{ background: profile.color }} aria-hidden="true">
          {profile.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="tv-prof-name">{profile.name}</span>
      </button>
      {open && (
        <div className="tv-prof-menu" role="menu">
          <p className="tv-prof-title">¿Quién está viendo?</p>
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={p.id === profile.id}
              className="tv-prof-item"
              onClick={() => {
                onSelect(p.id);
                setOpen(false);
              }}
            >
              <span className="tv-avatar" style={{ background: p.color }} aria-hidden="true">
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              {p.name}
            </button>
          ))}
          <form
            className="tv-prof-new"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              onCreate(name);
              setName('');
              setOpen(false);
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nuevo perfil" maxLength={24} aria-label="Nombre del nuevo perfil" />
            <button type="submit" className="small-btn primary" disabled={!name.trim()}>
              Crear
            </button>
          </form>
          <button
            type="button"
            className="tv-prof-manage"
            onClick={() => {
              onManage();
              setOpen(false);
            }}
          >
            Gestionar perfiles y copias de seguridad
          </button>
        </div>
      )}
    </div>
  );
}

function ProfilePanel({
  pid,
  profiles,
  profile,
  persisted,
  onRename,
  onRemove,
  onImported,
  reloadGuide,
}: {
  pid: string;
  profiles: Profile[];
  profile: Profile;
  persisted: string;
  onRename: (name: string) => void;
  onRemove: () => void;
  onImported: (msg: string) => void;
  reloadGuide: (url: string, name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState(profile.name);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setName(profile.name), [profile.name]);
  return (
    <section className="panel tv-profile-panel" aria-labelledby="tv-perfil-titulo" data-testid="tv-profile-panel">
      <h2 id="tv-perfil-titulo">Perfil</h2>
      <p className="sub">
        Tus listas, favoritos y guías se guardan en este navegador, separados por perfil.{' '}
        {persisted === 'si'
          ? 'El navegador ha aceptado guardarlos de forma permanente: no los borrará aunque le falte espacio.'
          : persisted === 'no'
            ? 'El navegador no ha confirmado el guardado permanente: haz una copia de seguridad de vez en cuando.'
            : ''}{' '}
        Cada navegador y cada dirección (http y https cuentan como webs distintas) tienen sus propios datos: para llevarlos a otro sitio, usa la copia de seguridad.
      </p>
      <form
        className="tv-form tv-prof-form"
        onSubmit={(e) => {
          e.preventDefault();
          onRename(name);
          setMsg('Nombre guardado.');
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} aria-label="Nombre del perfil" />
        <button type="submit" className="small-btn">
          Renombrar
        </button>
        <button
          type="button"
          className="small-btn"
          onClick={async () => {
            const b = await exportProfile(pid, profile);
            const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `tele90-perfil-${profile.name.replace(/[^\w-]+/g, '_')}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            setMsg('Copia descargada. Guárdala donde quieras (el archivo incluye las direcciones de tus listas).');
          }}
        >
          Descargar copia
        </button>
        <button type="button" className="small-btn" onClick={() => fileRef.current?.click()}>
          Restaurar copia
        </button>
        <input
          ref={fileRef}
          type="file"
          className="sr-only"
          data-testid="tv-backup-file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const b = readBackup(await f.text());
              await writeBackup(pid, b);
              for (const g of b.guideUrls) await reloadGuide(g.url, g.name).catch(() => undefined);
              onImported(`Copia restaurada en «${profile.name}»: ${b.lists.length === 1 ? '1 lista' : `${b.lists.length} listas`}${b.guideUrls.length ? ` y ${b.guideUrls.length} guías` : ''}.`);
            } catch (err) {
              setMsg((err as Error).message);
            }
          }}
        />
        {profiles.length > 1 && (
          <button
            type="button"
            className="small-btn danger"
            onClick={() => {
              if (confirm(`¿Borrar el perfil «${profile.name}» y todo lo que tiene?`)) onRemove();
            }}
          >
            Borrar perfil
          </button>
        )}
      </form>
      {msg && (
        <p className="field-ok" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

/* ───────────── Nube ───────────── */
/** Códigos de enlace ya usados en esta visita (la vista se vuelve a montar al restaurar). */
const JOINED = new Set<string>();
function CloudPanel({ join, compact = false }: { join?: string; compact?: boolean }) {
  const cloud = useCloud();
  const [input, setInput] = useState(join ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const doJoin = async (v: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await joinCloud(v);
      setMsg({ ok: true, text: 'Listo: ya tienes aquí todo lo de tu nube.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  // Enlace #/tv/nube/CODIGO: se usa directamente
  useEffect(() => {
    if (join && cloud.available && !JOINED.has(join) && join !== cloud.code) {
      JOINED.add(join);
      doJoin(join);
    }
  }, [join, cloud.available, cloud.code]);
  if (!cloud.available) return null;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setMsg({ ok: false, text: 'El navegador no deja copiar: selecciona el código a mano.' });
    }
  };
  const when = cloud.savedAt ? new Date(cloud.savedAt).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <section className="panel tv-cloud" data-status={cloud.status} data-testid="tv-cloud" aria-labelledby="tv-nube-titulo">
      <div className="tv-cloud-head">
        <span className="tv-cloud-icon" aria-hidden="true">
          ☁
        </span>
        <div>
          <h2 id="tv-nube-titulo">Tu nube</h2>
          <p className="sub" data-testid="tv-cloud-status">
            {cloud.status === 'saving'
              ? 'Guardando…'
              : cloud.status === 'restored'
                ? 'Listo: ya tienes aquí todo lo de tu nube.'
                : cloud.status === 'error'
                ? `No se pudo guardar (${cloud.error ?? 'sin conexión'}). Se reintenta en el próximo cambio.`
                : cloud.code
                  ? `Todo guardado en tu servidor${when ? ` (${when})` : ''}. Aunque el navegador borre sus datos o cambies de móvil, tus listas vuelven solas.`
                  : 'En cuanto añadas una lista se guarda sola en tu servidor.'}
          </p>
        </div>
      </div>
      {cloud.code && !compact && (
        <div className="tv-cloud-code">
          <span>Tu código:</span>
          <code data-testid="tv-cloud-code">{cloud.code}</code>
          <button type="button" className="small-btn" onClick={() => copy(cloud.code!, 'code')}>
            {copied === 'code' ? 'Copiado' : 'Copiar código'}
          </button>
          <button type="button" className="small-btn" onClick={() => copy(cloudLink(cloud.code!), 'link')}>
            {copied === 'link' ? 'Copiado' : 'Copiar enlace'}
          </button>
        </div>
      )}
      {cloud.code && !compact && <p className="note">Guárdalo en tus notas. En otro móvil u ordenador, abre el enlace o pega el código aquí abajo y tendrás las mismas listas.</p>}
      <form
        className="tv-form tv-cloud-join"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) doJoin(input.trim());
        }}
      >
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="¿Tienes un código? t90-…" aria-label="Código de tu nube" spellCheck={false} autoCapitalize="off" data-testid="tv-cloud-input" />
        <button type="submit" className="small-btn primary" disabled={busy || !input.trim()}>
          {busy ? 'Recuperando…' : 'Recuperar mis listas'}
        </button>
      </form>
      {msg && (
        <p className={msg.ok ? 'field-ok' : 'field-error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
    </section>
  );
}

/* ───────────── Página ───────────── */
export function TvPage({ join }: { join?: string }) {
  const prof = useProfiles();
  const [importTick, setImportTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  if (!prof.ready) return <main id="contenido" className="tv-page" data-testid="tv-page" />;
  return (
    <TvProfileView
      key={`${prof.current}-${importTick}-${prof.tick}`}
      join={join}
      pid={prof.current}
      prof={prof}
      notice={notice}
      onImported={(m) => {
        setNotice(m);
        setImportTick((t) => t + 1);
      }}
    />
  );
}

type Tab = 'tele' | 'guia' | 'listas';

function TvProfileView({ pid, prof, onImported, notice, join }: { pid: string; prof: ReturnType<typeof useProfiles>; onImported: (msg: string) => void; notice: string | null; join?: string }) {
  const { online } = useStore();
  const { lists, favs, ready, addList, removeList, toggleFav } = useTv(pid);
  const epg = useGuides(pid);
  const sections = useSections(pid);
  const spares = useSpares(pid);
  // 0 = el canal; 1, 2… = sus repuestos
  const [spareIdx, setSpareIdx] = useState(0);
  const [spareNote, setSpareNote] = useState<string | null>(null);
  const last = useMemo(() => readLast(pid), [pid]);
  const [tab, setTab] = useState<Tab | null>(null);
  const [listId, setListId] = useState<string | undefined>(last.list);
  const [channelId, setChannelId] = useState<string | undefined>(last.channel);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string>('todos');
  const [states, setStates] = useState<Record<string, PlaybackState>>({});
  const [attempt, setAttempt] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const setRef = useRef<HTMLDivElement>(null);

  // Sin listas, se empieza en «Listas»; con listas, en la tele.
  useEffect(() => {
    if (ready && tab === null) setTab(lists.length && !join ? 'tele' : 'listas');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const activeTab: Tab = tab ?? (ready && lists.length === 0 ? 'listas' : 'tele');

  const list = lists.find((l) => l.id === listId) ?? lists[0];
  useEffect(() => {
    if (list && list.id !== listId) setListId(list.id);
  }, [list, listId]);
  useEffect(() => {
    setGroup('todos');
    setQuery('');
  }, [list?.id]);

  const groups = useMemo(() => {
    const count = new Map<string, number>();
    for (const c of list?.channels ?? []) for (const g of c.groups) count.set(g, (count.get(g) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [list]);

  const activeGroup = group === 'todos' || group === 'favoritos' || groups.includes(group) ? group : 'todos';
  // La búsqueda filtra sin bloquear lo que escribes
  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return (list?.channels ?? []).filter(
      (c) => (activeGroup === 'todos' || (activeGroup === 'favoritos' ? favs.includes(c.id) : c.groups.includes(activeGroup))) && (!q || c.name.toLowerCase().includes(q)),
    );
  }, [list, activeGroup, deferredQuery, favs]);
  const mine = useMemo(() => {
    const m = new Map<Prog[], Channel>();
    for (const l of lists)
      for (const c of l.channels) {
        const p = epg.find(c);
        if (p && !m.has(p)) m.set(p, c);
      }
    return m;
  }, [lists, epg.find]);
  const withGuide = useMemo(() => (list ? list.channels.filter((c) => epg.find(c)).length : 0), [list, epg.find]);

  const current: Channel | undefined = list?.channels.find((c) => c.id === channelId);
  const index = current ? visible.findIndex((c) => c.id === current.id) : -1;
  const number = current ? (list?.channels.indexOf(current) ?? 0) + 1 : 0;
  // Número de cada canal (sin buscarlo en la lista fila a fila)
  const numbers = useMemo(() => new Map((list?.channels ?? []).map((c, i) => [c.id, i + 1])), [list]);
  // Lista larga: se pintan los canales poco a poco según bajas (y siempre hasta el sintonizado)
  const [shown, setShown] = useState(STEP);
  useEffect(() => setShown(STEP), [list?.id, activeGroup, query]);
  const limit = Math.max(shown, index + 30);
  // El aviso del final de la lista vigila cuándo llegas: se engancha al aparecer (también al cambiar de pestaña)
  const moreIo = useRef<IntersectionObserver | null>(null);
  const moreRef = useCallback((el: HTMLDivElement | null) => {
    moreIo.current?.disconnect();
    moreIo.current = null;
    if (!el) return;
    // En escritorio la guía tiene su propio scroll; en el móvil se mueve la página entera
    const box = el.closest<HTMLElement>('.tv-channels');
    const scrolls = !!box && /auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 4;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setShown((n) => n + STEP * 2), { root: scrolls ? box : null, rootMargin: '600px' });
    io.observe(el);
    moreIo.current = io;
  }, []);

  /* ── Mando ── */
  const [osd, setOsd] = useState(0);
  const [idle, setIdle] = useState(false);
  const [isFs, setIsFs] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoMuted, setAutoMuted] = useState(false);
  const [noAudio, setNoAudio] = useState(false);
  const [paused, setPaused] = useState(false);
  const [digits, setDigits] = useState('');
  const idleTimer = useRef<number>(0);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 3500);
  }, []);

  const tune = (c: Channel | undefined, l = list) => {
    if (!c || !l) return;
    setChannelId(c.id);
    setSpareIdx(0);
    setSpareNote(null);
    setAttempt(0);
    setOsd((n) => n + 1);
    wake();
    try {
      localStorage.setItem(lastKey(pid), JSON.stringify({ list: l.id, channel: c.id }));
    } catch {
      /* sin almacenamiento */
    }
    // Mover solo la lista de canales (no la página) para que el canal se vea
    requestAnimationFrame(() => {
      const box = listRef.current;
      const el = box?.querySelector<HTMLElement>(`[data-channel="${c.id}"]`);
      if (!box || !el || box.scrollHeight <= box.clientHeight) return;
      const top = el.offsetTop;
      if (top < box.scrollTop) box.scrollTop = top - 4;
      else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 4;
    });
  };
  const tuneRef = useRef(tune);
  tuneRef.current = tune;
  const onTune = useCallback((c: Channel) => tuneRef.current(c), []);
  const zap = (dir: 1 | -1) => {
    if (!visible.length) return;
    const i = index < 0 ? (dir === 1 ? 0 : visible.length - 1) : (index + dir + visible.length) % visible.length;
    tune(visible[i]);
  };
  const video = () => setRef.current?.querySelector('video') as FsVideo | null;
  const reload = () => {
    setAttempt((a) => a + 1);
    wake();
  };
  const toggleMute = () => {
    const v = video();
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 1;
    setAutoMuted(false);
  };
  const togglePlay = () => {
    const v = video();
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  };
  const toggleFs = async () => {
    const el = setRef.current as FsEl | null;
    if (!el) return;
    if (fsElement()) {
      await (document.exitFullscreen?.() ?? (document as Document & { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.());
      return;
    }
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else video()?.webkitEnterFullscreen?.(); // iPhone: solo el vídeo puede ir a pantalla completa
      (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => undefined);
    } catch {
      video()?.webkitEnterFullscreen?.();
    }
  };

  useEffect(() => {
    const on = () => setIsFs(fsElement() === setRef.current);
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);

  // Estado del vídeo actual (silencio, pausa)
  useEffect(() => {
    const v = video();
    setAutoMuted(false);
    setNoAudio(false);
    if (!v) return;
    const onNoAudio = () => setNoAudio(true);
    v.addEventListener('tele90:no-audio', onNoAudio);
    const sync = () => {
      setMuted(v.muted);
      setPaused(v.paused);
    };
    const onAuto = () => {
      setAutoMuted(true);
      sync();
    };
    sync();
    for (const ev of ['volumechange', 'play', 'pause', 'playing']) v.addEventListener(ev, sync);
    v.addEventListener('tele90:muted-autoplay', onAuto);
    return () => {
      for (const ev of ['volumechange', 'play', 'pause', 'playing']) v.removeEventListener(ev, sync);
      v.removeEventListener('tele90:muted-autoplay', onAuto);
      v.removeEventListener('tele90:no-audio', onNoAudio);
    };
  }, [current?.id, attempt, activeTab, spareIdx]);

  // OSD: nombre del canal unos segundos al cambiar
  const [osdOn, setOsdOn] = useState(false);
  useEffect(() => {
    if (!osd) return;
    setOsdOn(true);
    const t = setTimeout(() => setOsdOn(false), 3000);
    return () => clearTimeout(t);
  }, [osd]);

  // Marcar un número de canal con el teclado
  useEffect(() => {
    if (!digits) return;
    const t = setTimeout(() => {
      const n = parseInt(digits, 10);
      const c = list?.channels[n - 1];
      if (c) tune(c);
      setDigits('');
    }, 1300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits]);

  // Teclado: flechas, números, F, M, R, espacio
  const keyRef = useRef<(e: globalThis.KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e) => {
    if (activeTab !== 'tele' || !current) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowUp' || k === 'PageUp' || k === 'ChannelUp') zap(-1);
    else if (k === 'ArrowDown' || k === 'PageDown' || k === 'ChannelDown') zap(1);
    else if (k === 'f' || k === 'F') toggleFs();
    else if (k === 'm' || k === 'M') toggleMute();
    else if (k === 'r' || k === 'R') reload();
    else if (k === ' ' && t?.tagName !== 'BUTTON') togglePlay();
    else if (/^\d$/.test(k)) setDigits((d) => (d + k).slice(-4));
    else return;
    e.preventDefault();
    wake();
  };
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => keyRef.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  // Gestos en la pantalla: deslizar arriba/abajo cambia de canal, toque muestra el mando, doble toque = pantalla completa
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTap = useRef(0);
  const onTouchStart = (e: React.TouchEvent) => {
    const p = e.touches[0];
    touch.current = { x: p.clientX, y: p.clientY, t: Date.now() };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - s.x;
    const dy = p.clientY - s.y;
    if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      zap(dy < 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - s.t < 350) {
      const now = Date.now();
      if (now - lastTap.current < 320) {
        lastTap.current = 0;
        toggleFs();
      } else {
        lastTap.current = now;
        if (idle) wake();
        else setIdle(true);
      }
    }
  };

  const chain: Spare[] = current ? (spares.map[current.id] ?? []) : [];
  const spare = spareIdx > 0 ? chain[spareIdx - 1] : undefined;
  // Lo que suena ahora: el canal o uno de sus repuestos
  const playing: Channel | undefined = current && spare ? { ...current, id: `${current.id}~${spare.id}`, name: spare.name, url: spare.url, insecure: spare.insecure, logo: spare.logo ?? current.logo } : current;
  const stateKey = playing?.id ?? '';
  const nextSpare = (from: number) => {
    for (let i = from; i <= chain.length; i++) {
      const sp = chain[i - 1];
      if (sp && (!sp.insecure || playableHere({ ...current!, insecure: true }))) return i;
    }
    return -1;
  };
  const tunedRef = useRef<string | undefined>(undefined);
  tunedRef.current = playing?.id;
  const trySpare = (i: number, auto: boolean) => {
    if (!current || i < 1 || i > chain.length) return;
    setSpareIdx(i);
    setAttempt(0);
    setSpareNote(auto ? `${spareIdx === 0 ? current.name : (chain[spareIdx - 1]?.name ?? 'El repuesto')} no va: probando el repuesto ${i}, ${chain[i - 1].name}.` : null);
    wake();
  };
  const source: Source | null = playing
    ? { id: playing.id, kind: 'video', provider: playing.name, url: playing.url, format: guessFormat(playing.url) === 'auto' ? 'hls' : guessFormat(playing.url), tryTs: true, origin: spare?.listName ?? list?.name ?? 'Lista' }
    : null;
  const nowProg = current ? nowNext(epg.find(current), epg.now).now : undefined;
  const totalChannels = lists.reduce((a, l) => a + l.channels.length, 0);

  return (
    <main id="contenido" className="tv-page page-enter" data-testid="tv-page" data-tab={activeTab}>
      <div className="st-wrap">
        <div className="tv-topbar">
          <span className="tv-head-icon" aria-hidden="true">
            <IconTv />
          </span>
          <div className="tv-topbar-title">
            <h1>Tele90 TV</h1>
            <p>{lists.length ? `${totalChannels} canales en ${lists.length === 1 ? '1 lista' : `${lists.length} listas`}` : 'Añade una lista para empezar'}</p>
          </div>
          <ProfileSwitch profiles={prof.profiles} profile={prof.profile} onSelect={prof.select} onCreate={prof.create} onManage={() => setTab('listas')} />
        </div>

        {notice && (
          <p className="field-ok tv-notice" role="status" data-testid="tv-notice">
            {notice}
          </p>
        )}

        <nav className="tv-tabs" role="tablist" aria-label="Secciones de la tele">
          <button type="button" role="tab" aria-selected={activeTab === 'tele'} onClick={() => setTab('tele')} data-testid="tv-tab-tele" disabled={!lists.length}>
            <IconTv /> Tele
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'guia'} onClick={() => setTab('guia')} data-testid="tv-mode-guia" disabled={!epg.guides.length}>
            <IconCalendar /> Programación{epg.guides.length ? <em>{epg.all.length}</em> : null}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'listas'} onClick={() => setTab('listas')} data-testid="tv-tab-listas">
            <IconLibrary /> Listas y perfil
          </button>
        </nav>

        {activeTab === 'guia' && epg.guides.length > 0 && (
          <FullGuide
            rows={epg.all}
            now={epg.now}
            mine={mine}
            onWatch={(c) => {
              const l = lists.find((x) => x.channels.includes(c));
              if (l) setListId(l.id);
              setTab('tele');
              setTimeout(() => tune(c, l));
              window.scrollTo({ top: 0 });
            }}
          />
        )}

        {activeTab === 'tele' && ready && list ? (
          <div className="tv-layout">
            <div
              className="tv-set"
              ref={setRef}
              data-fs={isFs || undefined}
              data-idle={(idle && isFs) || undefined}
              onMouseMove={wake}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button, a')) return;
                toggleFs();
              }}
            >
              {playing && !playableHere(playing) ? (
                <OpenOutside key={playing.id} channel={playing} />
              ) : (
                <Player
                  source={source}
                  state={playing ? states[stateKey] : undefined}
                  online={online}
                  attempt={attempt}
                  hasAlternative={visible.length > 1 || nextSpare(spareIdx + 1) > 0}
                  onState={(s) => {
                    if (!playing) return;
                    setStates((p) => ({ ...p, [stateKey]: s }));
                    // Canal caído: al siguiente repuesto, solo
                    if (s.kind === 'error') {
                      const n = nextSpare(spareIdx + 1);
                      const failed = playing.id;
                      // Solo si sigue sintonizado lo que ha fallado (no si ya has cambiado de canal)
                      if (n > 0) setTimeout(() => tunedRef.current === failed && trySpare(n, true), 700);
                    }
                    if (s.kind === 'playing' && spareIdx === 0) setSpareNote(null);
                  }}
                  onTryNext={() => {
                    const n = nextSpare(spareIdx + 1);
                    if (n > 0) trySpare(n, false);
                    else zap(1);
                  }}
                  onRetry={reload}
                  autoPlay
                  nativeControls={false}
                  labels={{ next: 'Siguiente canal', empty: 'Elige un canal de la guía.', noAlternative: 'No hay más canales en esta vista.' }}
                />
              )}

              {current && (osdOn || digits) && (
                <div className="tv-osd" aria-live="polite" data-testid="tv-osd">
                  <span className="tv-osd-num num">{digits ? `CH ${digits.padEnd(3, '_')}` : `CH ${String(number).padStart(3, '0')}`}</span>
                  {!digits && (
                    <span className="tv-osd-text">
                      <strong>{current.name}</strong>
                      {nowProg && <em>{nowProg.t}</em>}
                    </span>
                  )}
                </div>
              )}

              {noAudio && (
                <p className="tv-noaudio" data-testid="tv-noaudio">
                  Sin sonido: el audio de este canal va en un formato que el navegador no reproduce. La imagen sí.
                </p>
              )}

              {autoMuted && muted && (
                <button type="button" className="tv-unmute" onClick={toggleMute} data-testid="tv-unmute">
                  {I.mute} Toca para activar el sonido
                </button>
              )}

              {(spareIdx > 0 || spareNote) && current && (
                <div className="tv-spare-badge" data-testid="tv-spare-badge">
                  <span>{spareNote ?? `Repuesto ${spareIdx}: ${spare?.name ?? ''}`}</span>
                  {spareIdx > 0 && (
                    <button type="button" onClick={() => {
                      setSpareIdx(0);
                      setSpareNote(null);
                      setAttempt((a) => a + 1);
                    }}>
                      Volver al principal
                    </button>
                  )}
                </div>
              )}

              {states[stateKey]?.kind === 'loading' && playing && playableHere(playing) && (
                <div className="tv-tuning" aria-hidden="true">
                  <span />
                  Sintonizando…
                </div>
              )}

              <div className="tv-controls">
                <span className="tv-led num" aria-label={current ? `Canal ${number}` : 'Sin canal'} data-testid="tv-led">
                  CH {String(number).padStart(3, '0')}
                </span>
                <span className="tv-current">
                  {current?.logo && <img decoding="async" key={current.logo} src={current.logo} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                  <span>
                    <strong>{current?.name ?? 'Sin canal'}</strong>
                    {nowProg ? <em>{nowProg.t}</em> : current?.quality ? <em>{current.quality}</em> : null}
                  </span>
                </span>
                <div className="tv-keys">
                  <button type="button" className="tv-key" onClick={togglePlay} aria-label={paused ? 'Reproducir' : 'Pausar'} disabled={!current}>
                    {paused ? I.play : I.pause}
                  </button>
                  <button type="button" className="tv-key" onClick={toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'} disabled={!current} data-testid="tv-mute">
                    {muted ? I.mute : I.sound}
                  </button>
                  <button type="button" className="tv-key" onClick={reload} aria-label="Recargar canal" disabled={!current} data-testid="tv-reload">
                    {I.reload}
                  </button>
                  <button type="button" className="tv-key" onClick={toggleFs} aria-label={isFs ? 'Salir de pantalla completa' : 'Pantalla completa'} data-testid="tv-fullscreen">
                    {isFs ? I.exitFull : I.full}
                  </button>
                  <span className="tv-ch-rocker">
                    <button type="button" className="tv-key" onClick={() => zap(-1)} aria-label="Canal anterior">
                      ▲
                    </button>
                    <button type="button" className="tv-key" onClick={() => zap(1)} aria-label="Canal siguiente" data-testid="tv-next">
                      ▼
                    </button>
                  </span>
                </div>
              </div>
            </div>

            <aside className="tv-guide" aria-label="Guía de canales">
              {lists.length > 1 && (
                <div className="tv-lists" role="tablist">
                  {lists.map((l) => (
                    <button key={l.id} type="button" role="tab" aria-selected={l.id === list.id} className="chip" onClick={() => setListId(l.id)}>
                      {l.name}
                    </button>
                  ))}
                </div>
              )}
              <input className="tv-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar canal" aria-label="Buscar canal" data-testid="tv-search" />
              <div className="tv-groups">
                {['todos', 'favoritos', ...groups].map((g) => (
                  <button key={g} type="button" className="chip" aria-pressed={activeGroup === g} onClick={() => setGroup(g)}>
                    {g === 'todos' ? 'Todos' : g === 'favoritos' ? (
                      <>
                        <IconStar filled /> Favoritos
                      </>
                    ) : (
                      groupName(g)
                    )}
                  </button>
                ))}
              </div>
              <div className="tv-channels" ref={listRef} data-testid="tv-channels">
                {visible.length === 0 ? (
                  <p className="agenda-empty">{activeGroup === 'favoritos' ? 'Marca canales con la estrella para tenerlos aquí.' : 'Ningún canal coincide.'}</p>
                ) : (
                  <>
                    {visible.slice(0, limit).map((c) => (
                      <ChannelRow
                        key={c.id}
                        c={c}
                        n={numbers.get(c.id) ?? 0}
                        on={c.id === current?.id}
                        failed={states[c.id]?.kind === 'error'}
                        fav={favs.includes(c.id)}
                        now={nowNext(epg.find(c), epg.now).now?.t}
                        spares={spares.map[c.id]?.length ?? 0}
                        onTune={onTune}
                        onFav={toggleFav}
                      />
                    ))}
                    {visible.length > limit && (
                      <div className="tv-more" ref={moreRef} data-testid="tv-more">
                        Cargando más canales… ({visible.length - limit})
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>

            <div className="tv-info">
              {playing && playableHere(playing) && <QuickOutside channel={playing} failed={states[stateKey]?.kind === 'error'} />}
              {current && (
                <SparesPanel
                  channel={current}
                  lists={lists}
                  spares={chain}
                  active={spareIdx}
                  onAdd={(sp) => spares.add(current.id, sp)}
                  onRemove={(id) => {
                    if (spare?.id === id) setSpareIdx(0);
                    spares.remove(current.id, id);
                  }}
                  onMove={(id, d) => spares.move(current.id, id, d)}
                  onTry={(i) => trySpare(i, false)}
                />
              )}
              {current && <PinToSections channel={current} list={list} map={sections.map} onSet={sections.set} />}
              {current && <EpgNow key={current.id} progs={epg.find(current)} now={epg.now} />}
              <p className="note tv-hints">
                <b>Mando:</b> ▲ ▼ o desliza arriba/abajo sobre la tele para cambiar de canal · teclea el número del canal · <kbd>F</kbd> pantalla completa (o doble toque) · <kbd>M</kbd> silencio · <kbd>R</kbd> recargar.
              </p>
            </div>
          </div>
        ) : null}

        {activeTab === 'listas' && (
          <>
            {!lists.length && <CloudPanel join={join} compact />}
            <AddList
              onList={(name, text, url) => {
                const pl = addList(name, text, url);
                setListId(pl.id);
                setGroup('todos');
                return pl;
              }}
              onGuide={(src, name, progress, chunks) => epg.load(src, name, progress, chunks)}
              suggestions={SUGGESTED_GUIDES.filter((g) => !epg.guides.some((x) => x.url === g.url))}
              onWatch={() => setTab('tele')}
              onSections={() => document.getElementById('tv-apartados')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              status={(r) => {
                if (r.kind === 'list') {
                  const l = r.list;
                  if (!l.channels.length) {
                    const why = [l.skipped.other ? `${l.skipped.other} son de un tipo que el navegador no reproduce (rtmp, acestream…)` : '', l.skipped.invalid ? `${l.skipped.invalid} tienen direcciones rotas` : '']
                      .filter(Boolean)
                      .join(' y ');
                    return `La lista «${l.name}» se ha leído pero no trae ningún canal que se pueda usar${why ? `: ${why}` : ''}.`;
                  }
                  return `Lista «${l.name}» añadida: ${l.channels.length} canales.${l.epgUrl ? ' Trae su propia guía de programación: la tienes en «Tus listas».' : ''}`;
                }
                const g = r.guide;
                const n = Object.keys(g.progs).length;
                const total = Object.values(g.progs).reduce((a, p) => a + p.length, 0);
                return `Guía «${g.name}» cargada: ${total.toLocaleString('es-ES')} programas de ${n} canales para hoy y mañana. Los canales de tus listas que coincidan por nombre o tvg-id ya la muestran.`;
              }}
            />

            {lists.length > 0 && <SectionsPanel lists={lists} map={sections.map} onSet={sections.set} current={current} currentList={list} />}

            {lists.length > 0 && (
              <section className="panel" data-testid="tv-lists-panel">
                <h2>Tus listas</h2>
                <ul className="list-plain">
                  {lists.map((l) => (
                    <li key={l.id} className="card-row">
                      <div>
                        <strong>{l.name}</strong>
                        <div className="sub">
                          {l.channels.length} canales.
                          {l.skipped.http ? ` ${l.skipped.http} van por http y se abren fuera de la web.` : ''}
                          {l.skipped.invalid ? ` ${l.skipped.invalid} con direcciones no válidas.` : ''}
                          {l.skipped.other ? ` ${l.skipped.other} de tipo rtmp, acestream u otros que el navegador no reproduce.` : ''}
                        </div>
                      </div>
                      <div className="btns">
                        {l.epgUrl && !epg.guides.some((g) => g.url === l.epgUrl) && (
                          <button type="button" className="small-btn" disabled={!!epg.busy} onClick={() => epg.load(l.epgUrl!, `Guía de ${l.name}`).catch(() => undefined)}>
                            Cargar su guía
                          </button>
                        )}
                        <button type="button" className="small-btn" onClick={() => removeList(l.id)}>
                          Quitar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {epg.guides.length > 0 && (
              <section className="panel" data-testid="tv-guides">
                <h2>Guías de programación</h2>
                {list && (
                  <p className="sub">
                    {withGuide} de {list.channels.length} canales de «{list.name}» tienen guía.
                  </p>
                )}
                <ul className="list-plain">
                  {epg.guides.map((g) => (
                    <li key={g.id} className="card-row">
                      <div>
                        <strong>{g.name}</strong>
                        <div className="sub">
                          {Object.keys(g.progs).length} canales, {Object.values(g.progs).reduce((a, p) => a + p.length, 0).toLocaleString('es-ES')} programas. Actualizada{' '}
                          {new Date(g.updatedAt).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.
                        </div>
                      </div>
                      <div className="btns">
                        {g.url && (
                          <button type="button" className="small-btn" disabled={!!epg.busy} onClick={() => epg.load(g.url!, g.name).catch(() => undefined)}>
                            {epg.busy === g.name ? 'Actualizando…' : 'Actualizar'}
                          </button>
                        )}
                        <button type="button" className="small-btn" onClick={() => epg.remove(g.id)}>
                          Quitar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {lists.length > 0 && <CloudPanel join={join} />}
            {prof.profile && (
              <ProfilePanel
                pid={pid}
                profiles={prof.profiles}
                profile={prof.profile}
                persisted={prof.persisted}
                onRename={(n) => prof.rename(pid, n)}
                onRemove={() => prof.remove(pid)}
                onImported={onImported}
                reloadGuide={(url, name) => epg.load(url, name)}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
