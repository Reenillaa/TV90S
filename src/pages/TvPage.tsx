import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconExternal, IconStar, IconTv, IconUpload } from '../components/icons';
import { Player } from '../components/Player';
import { externalOpeners, fetchPlaylist, groupName, playableHere, singleM3U, useTv, type Channel } from '../lib/iptv';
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

function AddList({ onAdd }: { onAdd: (name: string, text: string, url?: string) => void }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const load = async (n: string, u: string) => {
    setBusy(true);
    setMsg(null);
    try {
      onAdd(n, await fetchPlaylist(u), u);
      setUrl('');
      setName('');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel tv-add" aria-labelledby="tv-add-titulo">
      <h2 id="tv-add-titulo">Añadir canales</h2>
      <p>
        Listas M3U (el formato de VLC o Kodi), por dirección o desde un archivo. Los canales https se ven aquí dentro; los http, que el navegador bloquea en una web
        segura, se abren en VLC o en otra pestaña.
      </p>
      <form
        className="tv-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) load(name.trim() || 'Mi lista', url.trim());
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre de la lista" maxLength={60} aria-label="Nombre de la lista" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Dirección de la lista (.m3u)" inputMode="url" spellCheck={false} aria-label="Dirección de la lista" data-testid="tv-url" />
        <button type="submit" className="small-btn primary" disabled={busy || !url.trim()}>
          {busy ? 'Leyendo…' : 'Añadir lista'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 8_000_000) return setMsg('El archivo supera 8 MB.');
            const text = await f.text();
            if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 5000))) return setMsg('Eso no parece una lista M3U.');
            onAdd(name.trim() || f.name.replace(/\.m3u8?$/i, ''), text);
            e.target.value = '';
          }}
        />
        <button type="button" className="small-btn" onClick={() => fileRef.current?.click()}>
          <IconUpload width={14} height={14} /> Desde archivo
        </button>
      </form>
      {msg && (
        <p className="field-error" role="alert">
          {msg}
        </p>
      )}
    </section>
  );
}

export function TvPage() {
  const { online } = useStore();
  const { lists, favs, ready, addList, removeList, toggleFav } = useTv();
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

  const groups = useMemo(() => {
    const count = new Map<string, number>();
    for (const c of list?.channels ?? []) for (const g of c.groups) count.set(g, (count.get(g) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [list]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list?.channels ?? []).filter(
      (c) => (group === 'todos' || (group === 'favoritos' ? favs.includes(c.id) : c.groups.includes(group))) && (!q || c.name.toLowerCase().includes(q)),
    );
  }, [list, group, query, favs]);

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
    ? { id: current.id, kind: 'video', provider: current.name, url: current.url, format: guessFormat(current.url) === 'auto' ? 'hls' : guessFormat(current.url), origin: list?.name ?? 'Lista' }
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

        {ready && list ? (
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
                  <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(g)}>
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
                  <p className="agenda-empty">{group === 'favoritos' ? 'Marca canales con la estrella para tenerlos aquí.' : 'Ningún canal coincide.'}</p>
                ) : (
                  visible.map((c) => {
                    const n = list.channels.indexOf(c) + 1;
                    const st = states[c.id];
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
          onAdd={(name, text, url) => {
            const pl = addList(name, text, url);
            setListId(pl.id);
            setGroup('todos');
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
                    </div>
                  </div>
                  <div className="btns">
                    <button type="button" className="small-btn" onClick={() => removeList(l.id)}>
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
