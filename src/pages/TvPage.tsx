import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconExternal, IconStar, IconTv, IconUpload } from '../components/icons';
import { Player } from '../components/Player';
import { fmtHour, looksXmltv, nowNext, openText, useGuides, type Guide, type Prog } from '../lib/epg';
import { externalOpeners, groupName, looksM3U, playableHere, singleM3U, useTv, type Channel, type Playlist } from '../lib/iptv';
import { useStore } from '../lib/store';
import type { PlaybackState, Source } from '../lib/types';
import { guessFormat } from '../lib/url';

const LAST = 'tele90:tv-ultimo';
const readLast = (): { list?: string; channel?: string } => {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? '{}');
  } catch {
    return {};
  }
};

/** Panel para emisiones http: el navegador no las reproduce dentro de una web https. */
function OpenOutside({ channel }: { channel: Channel }) {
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
}: {
  onList: (name: string, text: string, url?: string) => Playlist;
  onGuide: (src: string | File, name: string, progress: (p: { bytes: number }) => void, chunks: AsyncIterable<string>) => Promise<Guide>;
  status?: (r: Ingest) => string;
  suggestions?: { name: string; url: string }[];
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; href?: string } | null>(null);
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
      setUrl('');
      setName('');
      setMsg({ ok: true, text: status?.(result) ?? 'Hecho.' });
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

type GuideRow = { key: string; id: string; name: string; icon?: string; progs: Prog[] };

/** Toda la programación: cada canal de las guías, esté o no en tus listas. */
function FullGuide({ rows, now, mine, onWatch }: { rows: GuideRow[]; now: number; mine: Map<Prog[], Channel>; onWatch: (c: Channel) => void }) {
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(80);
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
      </div>
      {shown.length === 0 ? (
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
                  <span className="tv-ch-logo">{r.icon ? <img src={r.icon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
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
                    {cur?.i && <img className="tv-full-poster" src={cur.i} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />}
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
            <img className="tv-epg-poster" src={cur.i} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />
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

export function TvPage() {
  const { online } = useStore();
  const { lists, favs, ready, addList, removeList, toggleFav } = useTv();
  const epg = useGuides();
  const [mode, setMode] = useState<'tele' | 'guia'>('tele');
  const last = useMemo(readLast, []);
  const [listId, setListId] = useState<string | undefined>(last.list);
  const [channelId, setChannelId] = useState<string | undefined>(last.channel);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string>('todos');
  const [states, setStates] = useState<Record<string, PlaybackState>>({});
  const [attempt, setAttempt] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const list = lists.find((l) => l.id === listId) ?? lists[0];
  useEffect(() => {
    if (list && list.id !== listId) setListId(list.id);
  }, [list, listId]);
  // Al cambiar de lista, la categoría elegida puede no existir en la nueva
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
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list?.channels ?? []).filter(
      (c) => (activeGroup === 'todos' || (activeGroup === 'favoritos' ? favs.includes(c.id) : c.groups.includes(activeGroup))) && (!q || c.name.toLowerCase().includes(q)),
    );
  }, [list, activeGroup, query, favs]);
  const mine = useMemo(() => {
    const m = new Map<Prog[], Channel>();
    for (const l of lists) for (const c of l.channels) {
      const p = epg.find(c);
      if (p && !m.has(p)) m.set(p, c);
    }
    return m;
  }, [lists, epg.find]);
  const withGuide = useMemo(() => (list ? list.channels.filter((c) => epg.find(c)).length : 0), [list, epg.find]);

  const current: Channel | undefined = list?.channels.find((c) => c.id === channelId);
  const index = current ? visible.findIndex((c) => c.id === current.id) : -1;
  const number = current ? (list?.channels.indexOf(current) ?? 0) + 1 : 0;

  const tune = (c: Channel | undefined) => {
    if (!c || !list) return;
    setChannelId(c.id);
    setAttempt(0);
    try {
      localStorage.setItem(LAST, JSON.stringify({ list: list.id, channel: c.id }));
    } catch {
      /* sin almacenamiento */
    }
    listRef.current?.querySelector<HTMLElement>(`[data-channel="${c.id}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const zap = (dir: 1 | -1) => {
    if (!visible.length) return;
    const i = index < 0 ? (dir === 1 ? 0 : visible.length - 1) : (index + dir + visible.length) % visible.length;
    tune(visible[i]);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      zap(-1);
    } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      zap(1);
    }
  };

  const source: Source | null = current
    ? { id: current.id, kind: 'video', provider: current.name, url: current.url, format: guessFormat(current.url) === 'auto' ? 'hls' : guessFormat(current.url), tryTs: true, origin: list?.name ?? 'Lista' }
    : null;

  return (
    <main id="contenido" className="tv-page page-enter" data-testid="tv-page">
      <div className="st-wrap">
        <header className="st-head tv-head" style={{ ['--accent' as string]: '#ffb000' }}>
          <span className="tv-head-icon" aria-hidden="true">
            <IconTv />
          </span>
          <div>
            <h1>Tele90 TV</h1>
            <p>{lists.length ? `${lists.reduce((a, l) => a + l.channels.length, 0)} canales en ${lists.length === 1 ? '1 lista' : `${lists.length} listas`}. Usa CH ▲ y CH ▼ o las flechas para hacer zapping.` : 'Añade una lista de canales para empezar.'}</p>
          </div>
        </header>

        {epg.guides.length > 0 && (
          <div className="tv-modes" role="tablist" aria-label="Vista">
            <button type="button" role="tab" className="chip" aria-selected={mode === 'tele'} onClick={() => setMode('tele')}>
              <IconTv /> Tele
            </button>
            <button type="button" role="tab" className="chip" aria-selected={mode === 'guia'} onClick={() => setMode('guia')} data-testid="tv-mode-guia">
              Programación · {epg.all.length} canales
            </button>
          </div>
        )}

        {mode === 'guia' && epg.guides.length > 0 && (
          <FullGuide
            rows={epg.all}
            now={epg.now}
            mine={mine}
            onWatch={(c) => {
              const l = lists.find((x) => x.channels.includes(c));
              if (l) setListId(l.id);
              setMode('tele');
              setTimeout(() => {
                setChannelId(c.id);
                setAttempt(0);
              });
              window.scrollTo({ top: 0 });
            }}
          />
        )}

        {mode === 'tele' && ready && list ? (
          <div className="tv-layout">
            <div className="tv-now" onKeyDown={onKey}>
              <div className="tv-set">
                {current && !playableHere(current) ? (
                  <OpenOutside key={current.id} channel={current} />
                ) : (
                <Player
                  source={source}
                  state={current ? states[current.id] : undefined}
                  online={online}
                  attempt={attempt}
                  hasAlternative={visible.length > 1}
                  onState={(s) => current && setStates((p) => ({ ...p, [current.id]: s }))}
                  onTryNext={() => zap(1)}
                  onRetry={() => setAttempt((a) => a + 1)}
                  labels={{ next: 'Siguiente canal', empty: 'Elige un canal de la guía.', noAlternative: 'No hay más canales en esta vista.' }}
                />
                )}
                <div className="tv-controls">
                  <span className="tv-led num" aria-label={current ? `Canal ${number}` : 'Sin canal'} data-testid="tv-led">
                    CH {String(number).padStart(3, '0')}
                  </span>
                  <span className="tv-current">
                    {current?.logo && <img key={current.logo} src={current.logo} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                    <strong>{current?.name ?? 'Sin canal'}</strong>
                    {current?.quality && <em>{current.quality}</em>}
                  </span>
                  <button type="button" className="round-btn" onClick={() => zap(-1)} aria-label="Canal anterior">
                    ▲
                  </button>
                  <button type="button" className="round-btn" onClick={() => zap(1)} aria-label="Canal siguiente" data-testid="tv-next">
                    ▼
                  </button>
                </div>
              </div>
              {current && playableHere(current) && <QuickOutside channel={current} failed={states[current.id]?.kind === 'error'} />}
              {current && <EpgNow key={current.id} progs={epg.find(current)} now={epg.now} />}
              <p className="note">Algunos canales no se dejan ver desde una web (permisos del servidor, región o formato). Si uno falla, pasa al siguiente.</p>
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
                  visible.map((c) => {
                    const n = list.channels.indexOf(c) + 1;
                    const st = states[c.id];
                    const on = nowNext(epg.find(c), epg.now).now;
                    return (
                      <div key={c.id} className="tv-ch" data-channel={c.id} data-on={c.id === current?.id || undefined} data-failed={st?.kind === 'error' || undefined} data-outside={!playableHere(c) || undefined}>
                        <button type="button" className="tv-ch-main" onClick={() => tune(c)} aria-current={c.id === current?.id ? 'true' : undefined}>
                          <span className="tv-ch-num num">{String(n).padStart(3, '0')}</span>
                          <span className="tv-ch-logo">{c.logo ? <img src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <IconTv />}</span>
                          <span className="tv-ch-name">
                            <strong>{c.name}</strong>
                            <span>
                              {c.groups.map(groupName).join(', ')}
                              {c.quality ? `, ${c.quality}` : ''}
                              {!playableHere(c) ? ', se abre fuera (http)' : ''}
                              {st?.kind === 'error' ? ', no disponible' : ''}
                            </span>
                            {on && (
                              <span className="tv-ch-epg">
                                <b>Ahora</b> {on.t}
                              </span>
                            )}
                          </span>
                        </button>
                        <button type="button" className="follow" aria-pressed={favs.includes(c.id)} onClick={() => toggleFav(c.id)} aria-label={favs.includes(c.id) ? `Quitar ${c.name} de favoritos` : `Añadir ${c.name} a favoritos`}>
                          <IconStar filled={favs.includes(c.id)} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        ) : null}

        <AddList
          onList={(name, text, url) => {
            const pl = addList(name, text, url);
            setListId(pl.id);
            setGroup('todos');
            return pl;
          }}
          onGuide={(src, name, progress, chunks) => epg.load(src, name, progress, chunks)}
          suggestions={SUGGESTED_GUIDES.filter((g) => !epg.guides.some((x) => x.url === g.url))}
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

        {lists.length > 0 && (
          <section className="panel">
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
      </div>
    </main>
  );
}
