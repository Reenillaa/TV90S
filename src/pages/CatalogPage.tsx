import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND_LABEL, TeamLogo } from '../components/bits';
import { IconAlert, IconDownload, IconPlus, IconUpload } from '../components/icons';
import { emptySource, SourceFields, validateSource, type SourceDraft } from '../components/SourceFields';
import { entrySig, expandEntry, mergeCorrection, splitCorrection } from '../lib/catalog';
import { hrefFor } from '../lib/router';
import { useStore, type ImportReport } from '../lib/store';
import { fmtDay, fmtTime, isoToMadridLocal, madridLocalToISO } from '../lib/time';
import type { Match, MatchStatus, Sport } from '../lib/types';
import { setLogosEnabled, useLogosEnabled } from '../lib/teamLook';
import { setYtKey, testKey, useYtKey } from '../lib/live/youtube';
import { domainOf, isRelative, resolveAppUrl } from '../lib/url';
import { detectLink, extractLinks, guessMatch, type SourceRule } from '../lib/linkmatch';
import { dbGet, dbSet } from '../lib/db';
import type { SourceKind } from '../lib/types';

const TABS = [
  ['fuentes', 'Mis fuentes'],
  ['nuevo', 'Añadir partido'],
  ['importar', 'Importar y exportar'],
  ['feeds', 'Feeds'],
  ['pendientes', 'Fuentes pendientes'],
  ['duplicados', 'Duplicados'],
  ['mis', 'Mis emisiones'],
  ['ajustes', 'Ajustes'],
] as const;
type Tab = (typeof TABS)[number][0];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Report({ r }: { r: ImportReport | null }) {
  if (!r) return null;
  const nothing = r.added === 0 && r.updated === 0 && r.pending === 0;
  return (
    <div className="report" role="status" data-testid="import-report">
      <strong>
        {nothing && r.errors.length === 0
          ? `Sin cambios: ${r.unchanged} emisiones ya estaban en el catálogo.`
          : `${plural(r.added, 'emisión nueva', 'emisiones nuevas')}, ${plural(r.updated, 'actualizada', 'actualizadas')}, ${r.unchanged} ya estaban.`}
      </strong>
      <ul>
        <li>
          Fichas en el catálogo: {r.matchesBefore} antes, {r.matchesAfter} ahora.
        </li>
        {r.pending > 0 && <li>{r.pending} fuentes de otros dominios esperan revisión en «Fuentes pendientes».</li>}
        {r.errors.slice(0, 8).map((e, i) => (
          <li key={i}>{e}</li>
        ))}
        {r.errors.length > 8 && <li>Y {r.errors.length - 8} avisos más.</li>}
      </ul>
    </div>
  );
}

function matchLine(m: Match) {
  return `${m.home.name} – ${m.away.name}`;
}

export function CatalogPage({ tab: rawTab }: { tab?: string }) {
  const tab: Tab = (TABS.find(([k]) => k === rawTab)?.[0] ?? 'fuentes') as Tab;
  const store = useStore();
  const { pending, doubts } = store;
  return (
    <main id="contenido" className="catalog-page page-enter" data-testid="catalog-page">
      <h1>Catálogo</h1>
      <p>
        Tus partidos y fuentes se guardan solo en este navegador. Para usarlos en otro dispositivo, exporta el JSON aquí e impórtalo allí.
      </p>
      <nav className="tabs" aria-label="Secciones del catálogo">
        {TABS.map(([k, label]) => {
          const n = k === 'pendientes' ? pending.length : k === 'duplicados' ? doubts.length : 0;
          return (
            <a key={k} href={hrefFor({ name: 'catalog', tab: k })} aria-current={tab === k ? 'page' : undefined}>
              {label}
              {n > 0 && <span className="n num">{n}</span>}
            </a>
          );
        })}
      </nav>
      {tab === 'fuentes' && <MySources />}
      {tab === 'nuevo' && <NewMatch />}
      {tab === 'importar' && <ImportExport />}
      {tab === 'feeds' && <Feeds />}
      {tab === 'pendientes' && <Pending />}
      {tab === 'duplicados' && <Duplicates />}
      {tab === 'mis' && <MyEntries />}
      {tab === 'ajustes' && <Settings />}
    </main>
  );
}

/* ------------------------------------------------------------------ */

function NewMatch() {
  const { addManual } = useStore();
  const [sport, setSport] = useState<Sport>('nfl');
  const [competition, setCompetition] = useState('');
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [when, setWhen] = useState(() => isoToMadridLocal(new Date(Math.ceil(Date.now() / 3600000) * 3600000).toISOString()));
  const [status, setStatus] = useState<MatchStatus>('scheduled');
  const [sources, setSources] = useState<SourceDraft[]>([emptySource()]);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setReport(null);
    const start = madridLocalToISO(when);
    if (!home.trim() || !away.trim()) return setError('Escribe los dos equipos.');
    if (!start) return setError('La fecha y hora no son válidas.');
    for (const s of sources) {
      const err = validateSource(s);
      if (err) return setError(err);
    }
    const { entries, errors } = expandEntry(
      {
        sport,
        competition,
        home,
        away,
        start,
        status,
        sources: sources.filter((s) => s.url.trim()).map((s) => ({ kind: s.kind, provider: s.provider, url: s.url, lang: s.lang || undefined })),
      },
      'Alta manual',
    );
    if (errors.length) return setError(errors[0]);
    setError(null);
    setReport(addManual(entries));
  };

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      data-testid="new-match-form"
    >
      <h2>Añadir partido</h2>
      <p>Si el partido ya existe (mismos equipos, aunque se escriban distinto, y hora parecida), las fuentes se suman a su ficha.</p>
      <div className="form-grid">
        <label className="field">
          Deporte
          <select value={sport} onChange={(e) => setSport(e.target.value as Sport)} name="sport">
            <option value="nfl">NFL</option>
            <option value="futbol">Fútbol</option>
          </select>
        </label>
        <label className="field">
          Competición
          <input value={competition} onChange={(e) => setCompetition(e.target.value)} maxLength={80} placeholder={sport === 'nfl' ? 'NFL Semana 14' : 'LaLiga'} name="competition" />
        </label>
        <label className="field">
          Local
          <input value={home} onChange={(e) => setHome(e.target.value)} maxLength={60} required name="home" placeholder={sport === 'nfl' ? 'New England Patriots' : 'Real Betis'} />
        </label>
        <label className="field">
          Visitante
          <input value={away} onChange={(e) => setAway(e.target.value)} maxLength={60} required name="away" placeholder={sport === 'nfl' ? 'Miami Dolphins' : 'Valencia CF'} />
        </label>
        <label className="field">
          Inicio (hora de Madrid)
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required name="start" />
        </label>
        <label className="field">
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value as MatchStatus)} name="status">
            <option value="scheduled">Programado</option>
            <option value="live">En directo</option>
            <option value="final">Finalizado</option>
          </select>
        </label>
      </div>
      {sources.map((s, i) => (
        <fieldset key={i} style={{ marginTop: 14 }}>
          <legend>Fuente {i + 1}</legend>
          <SourceFields value={s} onChange={(v) => setSources((prev) => prev.map((x, j) => (j === i ? v : x)))} idPrefix={`nuevo-${i}`} />
        </fieldset>
      ))}
      <div className="row-actions">
        <button type="button" className="small-btn" onClick={() => setSources((p) => [...p, emptySource()])}>
          <IconPlus width={14} height={14} /> Otra fuente
        </button>
        <button type="submit" className="small-btn primary">
          Guardar partido
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          <IconAlert />
          {error}
        </p>
      )}
      <Report r={report} />
    </form>
  );
}

/* ------------------------------------------------------------------ */

function ImportExport() {
  const { importText, exportJson, entries } = useStore();
  const [text, setText] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tele90-catalogo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <section className="panel">
        <h2>Importar JSON</h2>
        <p>
          Formato <code>tele90.catalog</code>, versión 1. Cada entrada es un partido con sus fuentes. Reimportar el mismo archivo no duplica nada.{' '}
          <a href={resolveAppUrl('demo/ejemplo-catalogo.json')} download>
            Descargar un ejemplo
          </a>
          .
        </p>
        <div className="row-actions" style={{ marginTop: 0, marginBottom: 12 }}>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            data-testid="import-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 5_000_000) {
                setReport({ added: 0, updated: 0, unchanged: 0, pending: 0, matchesBefore: 0, matchesAfter: 0, errors: ['El archivo supera 5 MB.'] });
                return;
              }
              setReport(importText(await f.text(), 'Archivo JSON'));
              e.target.value = '';
            }}
          />
          <button type="button" className="ghost" onClick={() => fileRef.current?.click()}>
            <IconUpload />
            Elegir archivo
          </button>
        </div>
        <label className="field">
          O pega el JSON aquí
          <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} data-testid="import-text" />
        </label>
        <div className="row-actions">
          <button type="button" className="small-btn primary" disabled={!text.trim()} onClick={() => setReport(importText(text, 'JSON pegado'))}>
            Importar texto
          </button>
        </div>
        <Report r={report} />
      </section>
      <section className="panel">
        <h2>Exportar</h2>
        <p>Descarga tu catálogo personal ({entries.length} emisiones), favoritos y correcciones de duplicados. La demo no se incluye.</p>
        <button type="button" className="ghost" onClick={download}>
          <IconDownload />
          Descargar JSON
        </button>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function Feeds() {
  const { importFeed } = useStore();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const read = async (target: string) => {
    setBusy(true);
    setReport(null);
    try {
      setReport(await importFeed(target));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel">
      <h2>Importar un feed</h2>
      <p>
        Lee feeds JSON documentados con el esquema <code>tele90.catalog</code> que permitan la lectura desde el navegador (CORS). Las fuentes que apunten a otros dominios
        quedan en «Fuentes pendientes» hasta que las apruebes.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) read(url.trim());
        }}
      >
        <label className="field">
          URL del feed (https)
          <input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" placeholder="https://ejemplo.org/feed.json" data-testid="feed-url" />
        </label>
        <div className="row-actions">
          <button className="small-btn primary" type="submit" disabled={busy || !url.trim()}>
            {busy ? 'Leyendo…' : 'Leer feed'}
          </button>
          <button className="small-btn" type="button" disabled={busy} onClick={() => read(resolveAppUrl('demo/feed-ejemplo.json'))} data-testid="feed-example">
            Probar con el feed de ejemplo
          </button>
        </div>
      </form>
      <Report r={report} />
      <p className="note">
        Páginas de terceros como <code>ntv.st/matches/raptor</code> no publican un feed documentado: añádelas a mano como «Página externa» en «Añadir partido» o desde la ficha.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function Pending() {
  const { pending, approvePending, rejectPending } = useStore();
  return (
    <section className="panel">
      <h2>Fuentes pendientes</h2>
      <p>Propuestas de feeds que apuntan a otros proveedores. Al aprobar una, se añade a la ficha del partido.</p>
      {pending.length === 0 ? (
        <p className="agenda-empty">No hay propuestas pendientes.</p>
      ) : (
        <ul className="list-plain" data-testid="pending-list">
          {pending.map((p) => (
            <li key={p.id} className="card-row">
              <div>
                <strong>
                  {p.entry.source?.provider} en {p.domain}
                </strong>
                <div className="sub">
                  {p.entry.home.name} – {p.entry.away.name}, {fmtDay(p.entry.start)} {fmtTime(p.entry.start)}. {p.entry.source ? KIND_LABEL[p.entry.source.kind] : ''}.
                </div>
                <div className="sub">Procedencia: {p.feedUrl}</div>
              </div>
              <div className="btns">
                <button type="button" className="small-btn primary" onClick={() => approvePending(p.id)}>
                  Aprobar
                </button>
                <button type="button" className="small-btn" onClick={() => rejectPending(p.id)}>
                  Descartar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

function MatchCard({ m }: { m: Match }) {
  return (
    <div className="card-row" style={{ gridTemplateColumns: '1fr' }}>
      <div>
        <strong>{matchLine(m)}</strong>
        <div className="sub">
          {m.competition}, {fmtDay(m.start)} {fmtTime(m.start)}. {m.sources.length} fuentes.
        </div>
      </div>
    </div>
  );
}

function Duplicates() {
  const { doubts, correct, matches, allEntries } = useStore();
  const grouped = useMemo(() => {
    return matches
      .filter((m) => m.signatures.length > 1)
      .map((m) => {
        const labels = m.signatures.map((sig) => {
          const e = allEntries.find((x) => entrySig(x) === sig);
          return { sig, label: e ? `${e.home.name} – ${e.away.name}, ${fmtTime(e.start)}` : sig };
        });
        return { m, labels };
      });
  }, [matches, allEntries]);

  return (
    <>
      <section className="panel">
        <h2>Posibles duplicados</h2>
        <p>Partidos que podrían ser el mismo. Tu decisión se guarda y se aplica en próximas importaciones.</p>
        {doubts.length === 0 ? (
          <p className="agenda-empty">No hay dudas pendientes.</p>
        ) : (
          <ul className="list-plain" data-testid="doubt-list">
            {doubts.map((d) => (
              <li key={`${d.a.id}-${d.b.id}`} className="panel" style={{ margin: 0, background: 'var(--carbon)' }}>
                <strong>{d.reason}</strong>
                <div className="doubt">
                  <MatchCard m={d.a} />
                  <MatchCard m={d.b} />
                </div>
                <div className="row-actions" style={{ marginTop: 6 }}>
                  <button type="button" className="small-btn primary" onClick={() => correct(mergeCorrection(d.a, d.b))}>
                    Unir en una ficha
                  </button>
                  <button type="button" className="small-btn" onClick={() => correct(splitCorrection(d.a, d.b))}>
                    Mantener separados
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>Fichas agrupadas</h2>
        <p>Fichas que reúnen emisiones con nombres u horas distintos. Si alguna no corresponde, sepárala.</p>
        {grouped.length === 0 ? (
          <p className="agenda-empty">No hay fichas agrupadas a partir de nombres distintos.</p>
        ) : (
          <ul className="list-plain">
            {grouped.map(({ m, labels }) => (
              <li key={m.id} className="panel" style={{ margin: 0, background: 'var(--carbon)' }}>
                <strong>{matchLine(m)}</strong>
                <ul className="list-plain" style={{ marginTop: 8 }}>
                  {labels.slice(1).map(({ sig, label }) => (
                    <li key={sig} className="card-row">
                      <div className="sub">Llegó como «{label}»</div>
                      <div className="btns">
                        <button
                          type="button"
                          className="small-btn"
                          onClick={() => {
                            for (const other of m.signatures.filter((s) => s !== sig)) correct({ type: 'split', a: other, b: sig, at: new Date().toISOString() });
                          }}
                        >
                          Separar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function MyEntries() {
  const { entries, removeEntries } = useStore();
  const list = [...entries].sort((a, b) => a.start.localeCompare(b.start));
  return (
    <section className="panel">
      <h2>Mis emisiones</h2>
      <p>Todo lo que has añadido o importado en este dispositivo.</p>
      {list.length === 0 ? (
        <p className="agenda-empty">Todavía no has añadido nada. Empieza en «Añadir partido» o importa un JSON.</p>
      ) : (
        <ul className="list-plain" data-testid="my-entries">
          {list.map((e) => (
            <li key={e.key} className="card-row">
              <div>
                <strong>
                  {e.home.name} – {e.away.name}
                </strong>
                <div className="sub">
                  {e.sport === 'nfl' ? 'NFL' : 'Fútbol'}, {e.competition}, {fmtDay(e.start)} {fmtTime(e.start)}.{' '}
                  {e.source ? `${e.source.provider} (${isRelative(e.source.url) ? 'local' : domainOf(e.source.url)}).` : 'Sin fuente.'} Procedencia: {e.source?.origin ?? 'Alta manual'}.
                </div>
              </div>
              <div className="btns">
                <button type="button" className="small-btn" onClick={() => removeEntries([e.key])}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

function YoutubeKey() {
  const saved = useYtKey();
  const [value, setValue] = useState(saved);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="setting yt-setting">
      <div>
        <strong id="ajuste-yt">Resúmenes oficiales dentro de la app</strong>
        <p>
          Con una clave gratuita de la API de YouTube, cada partido jugado muestra los resúmenes del canal oficial de su competición y se ven aquí, con el reproductor
          oficial de YouTube. La clave se guarda solo en este navegador.
        </p>
        <ol className="yt-steps">
          <li>
            Entra en <code>console.cloud.google.com</code>, crea un proyecto y activa «YouTube Data API v3».
          </li>
          <li>En «Credenciales», crea una clave de API.</li>
          <li>
            Restríngela a «Sitios web» con <code>{location.origin}/*</code> y a la API de YouTube.
          </li>
          <li>Pégala aquí y pulsa «Comprobar y guardar».</li>
        </ol>
        <form
          className="yt-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const k = value.trim();
            if (!k) {
              setYtKey('');
              setMsg('Clave quitada.');
              return;
            }
            setBusy(true);
            setMsg(null);
            const err = await testKey(k);
            setBusy(false);
            if (err) setMsg(err);
            else {
              setYtKey(k);
              setMsg('Clave guardada. Los resúmenes aparecerán en las fichas de los partidos jugados.');
            }
          }}
        >
          <input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Clave de API de YouTube" autoComplete="off" spellCheck={false} aria-labelledby="ajuste-yt" data-testid="yt-key" />
          <button type="submit" className="small-btn primary" disabled={busy}>
            {busy ? 'Comprobando…' : value.trim() ? 'Comprobar y guardar' : 'Quitar clave'}
          </button>
        </form>
        {msg && (
          <p className="note" role="status" data-testid="yt-msg">
            {msg}
          </p>
        )}
        {saved && !msg && <p className="note">Hay una clave guardada en este navegador.</p>}
      </div>
    </div>
  );
}

function Settings() {
  const logos = useLogosEnabled();
  const { data, setLiveMode } = useStore();
  const liveOn = data.mode === 'live';
  return (
    <section className="panel">
      <h2>Ajustes</h2>
      <div className="setting" style={{ marginBottom: 18 }}>
        <div>
          <strong id="ajuste-datos">Datos en tiempo real</strong>
          <p>
            Calendario, resultados y clasificaciones de la NFL y de las grandes competiciones de fútbol, leídos de ESPN desde tu navegador. Si no hay conexión
            o la fuente falla, se muestra la última copia guardada o la demo.
          </p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={liveOn} aria-labelledby="ajuste-datos" onClick={() => setLiveMode(!liveOn)} data-testid="live-switch" />
      </div>
      <YoutubeKey />
      <div className="setting">
        <div>
          <strong id="ajuste-escudos">Escudos oficiales</strong>
          <p>
            Los escudos se cargan desde Wikipedia y Wikimedia Commons cuando hay conexión; no se incluyen en la app. Son marcas de sus clubes y ligas. Si los
            desactivas, o sin conexión, cada equipo se muestra con sus iniciales y sus colores.
          </p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={logos} aria-labelledby="ajuste-escudos" onClick={() => setLogosEnabled(!logos)} data-testid="logos-switch" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mis fuentes: pegar enlaces y que cada uno vaya a su partido          */
/* ------------------------------------------------------------------ */

interface LinkRow {
  url: string;
  domain: string;
  error?: string;
  matchId: string;
  confidence: 'seguro' | 'dudoso' | 'ninguno';
  candidates: string[];
  kind: SourceKind;
  provider: string;
  lang: string;
  include: boolean;
}

const matchLabel = (m: Match) => `${m.home.short}–${m.away.short}, ${fmtDay(m.start)} ${fmtTime(m.start)}`;

function MySources() {
  const { matches, addManual } = useStore();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [rules, setRules] = useState<Record<string, SourceRule>>({});
  const [done, setDone] = useState<{ n: number; matches: Match[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    dbGet<Record<string, SourceRule>>('sourceRules').then((r) => setRules(r ?? {}));
  }, []);

  // Opciones del selector: por deporte y por fecha (lo más cercano a hoy primero).
  const options = useMemo(() => {
    const now = Date.now();
    return [...matches].sort((a, b) => Math.abs(Date.parse(a.start) - now) - Math.abs(Date.parse(b.start) - now));
  }, [matches]);
  const byId = useMemo(() => new Map(matches.map((m) => [m.id, m])), [matches]);

  const analyze = () => {
    setDone(null);
    const found = extractLinks(text);
    if (!found.length) {
      setRows([]);
      setNotice('No hay enlaces en el texto. Pega direcciones que empiecen por https://');
      return;
    }
    setNotice(null);
    setRows(
      found.map((f) => {
        const g = guessMatch(f.context, matches);
        const domain = domainOf(f.url);
        const rule = rules[domain];
        const det = detectLink(f.url);
        return {
          url: f.url,
          domain,
          error: f.error,
          matchId: g.match?.id ?? '',
          confidence: g.confidence,
          candidates: g.candidates.map((m) => m.id),
          kind: rule?.kind ?? det.kind,
          provider: rule?.provider ?? det.provider,
          lang: rule?.lang ?? 'es',
          include: !f.error && !!g.match,
        };
      }),
    );
  };

  const update = (i: number, patch: Partial<LinkRow>) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    const chosen = rows.filter((r) => r.include && !r.error && byId.has(r.matchId));
    const all = [];
    const errors: string[] = [];
    for (const r of chosen) {
      const m = byId.get(r.matchId)!;
      const { entries, errors: e } = expandEntry(
        { sport: m.sport, competition: m.competition, home: m.home, away: m.away, start: m.start, originId: m.originIds[0], source: { kind: r.kind, provider: r.provider, url: r.url, lang: r.lang || undefined } },
        'Alta manual',
      );
      all.push(...entries);
      errors.push(...e);
    }
    const res = addManual(all);
    // Lo que corriges para cada web se recuerda para la próxima vez.
    const nextRules = { ...rules };
    for (const r of chosen) nextRules[r.domain] = { provider: r.provider, kind: r.kind, lang: r.lang };
    setRules(nextRules);
    await dbSet('sourceRules', nextRules);
    const touched = [...new Set(chosen.map((r) => r.matchId))].map((id) => byId.get(id)!).filter(Boolean);
    setDone({ n: res.added, matches: touched });
    setNotice(errors.length ? errors[0] : res.unchanged ? `${res.unchanged} ya estaban añadidos.` : null);
    setRows([]);
    setText('');
  };

  const ready = rows.filter((r) => r.include && !r.error && r.matchId).length;

  return (
    <>
      <section className="panel sources-hub">
        <h2>Mis fuentes</h2>
        <p>
          Pega aquí todos tus enlaces, uno por línea o mezclados con texto («Patriots vs Bills https://…»). Tele90 reconoce los equipos en el texto o en la propia
          dirección (también alias como «NE Patriots» o «Atleti») y la fecha si aparece, y pone cada enlace en su partido. Revisa la propuesta antes de guardar.
        </p>
        <label className="field">
          Enlaces
          <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={'Patriots vs Bills https://…\nhttps://ejemplo.org/real-madrid-barcelona-2026-12-06'} data-testid="hub-text" />
        </label>
        <div className="row-actions">
          <button type="button" className="small-btn primary" disabled={!text.trim()} onClick={analyze} data-testid="hub-analyze">
            Analizar enlaces
          </button>
        </div>
        {notice && (
          <p className="note" role="status">
            {notice}
          </p>
        )}
        {done && (
          <div className="report" role="status" data-testid="hub-done">
            <strong>{done.n === 1 ? '1 enlace añadido' : `${done.n} enlaces añadidos`}.</strong>
            <ul>
              {done.matches.map((m) => (
                <li key={m.id}>
                  <a href={hrefFor({ name: 'match', id: m.id })}>
                    {m.home.name} – {m.away.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <section className="panel" aria-labelledby="propuesta-titulo">
          <h2 id="propuesta-titulo">Propuesta</h2>
          <p>
            {rows.length} enlaces. Los marcados en ámbar se reconocieron con seguridad; los de «Revisar» conviene comprobarlos.
          </p>
          <ul className="hub-list" data-testid="hub-list">
            {rows.map((r, i) => {
              const m = byId.get(r.matchId);
              const cands = r.candidates.map((id) => byId.get(id)).filter((x): x is Match => !!x);
              return (
                <li key={r.url} className="hub-row" data-confidence={r.error ? 'error' : r.matchId ? r.confidence : 'ninguno'} style={{ ['--i' as string]: Math.min(i, 12) }}>
                  <label className="hub-check">
                    <input type="checkbox" checked={r.include} disabled={!!r.error || !r.matchId} onChange={(e) => update(i, { include: e.target.checked })} />
                    <span className="sr-only">Añadir este enlace</span>
                  </label>
                  <div className="hub-main">
                    <div className="hub-url">
                      <strong>{r.domain}</strong>
                      <span title={r.url}>{r.url}</span>
                    </div>
                    {r.error ? (
                      <p className="field-error">
                        <IconAlert /> {r.error}
                      </p>
                    ) : (
                      <div className="hub-fields">
                        <div className="hub-match">
                          {m ? (
                            <span className="hub-teams" aria-hidden="true">
                              <TeamLogo team={m.home} sport={m.sport} size={26} />
                              <TeamLogo team={m.away} sport={m.sport} size={26} />
                            </span>
                          ) : null}
                          <select value={r.matchId} onChange={(e) => update(i, { matchId: e.target.value, include: !!e.target.value, confidence: 'seguro' })} aria-label="Partido" data-testid="hub-match">
                            <option value="">Elige el partido…</option>
                            {cands.length > 0 && (
                              <optgroup label="Coincidencias">
                                {cands.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {matchLabel(c)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {(['nfl', 'futbol'] as const).map((sp) => (
                              <optgroup key={sp} label={sp === 'nfl' ? 'NFL' : 'Fútbol'}>
                                {options
                                  .filter((o) => o.sport === sp && !r.candidates.includes(o.id))
                                  .map((o) => (
                                    <option key={o.id} value={o.id}>
                                      {matchLabel(o)}
                                    </option>
                                  ))}
                              </optgroup>
                            ))}
                          </select>
                          <span className="hub-badge" data-confidence={r.matchId ? r.confidence : 'ninguno'}>
                            {!r.matchId ? 'Sin partido' : r.confidence === 'seguro' ? 'Reconocido' : 'Revisar'}
                          </span>
                        </div>
                        <select value={r.kind} onChange={(e) => update(i, { kind: e.target.value as SourceKind })} aria-label="Tipo">
                          <option value="external">{KIND_LABEL.external}</option>
                          <option value="embed">{KIND_LABEL.embed}</option>
                          <option value="video">{KIND_LABEL.video}</option>
                        </select>
                        <input value={r.provider} onChange={(e) => update(i, { provider: e.target.value })} maxLength={60} aria-label="Nombre" />
                        <select value={r.lang} onChange={(e) => update(i, { lang: e.target.value })} aria-label="Idioma">
                          <option value="es">Español</option>
                          <option value="en">Inglés</option>
                          <option value="">Sin idioma</option>
                        </select>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="row-actions">
            <button type="button" className="small-btn primary" disabled={!ready} onClick={save} data-testid="hub-save">
              {ready === 1 ? 'Añadir 1 enlace' : `Añadir ${ready} enlaces`}
            </button>
            <button type="button" className="small-btn" onClick={() => setRows([])}>
              Descartar
            </button>
          </div>
        </section>
      )}

      {Object.keys(rules).length > 0 && (
        <section className="panel">
          <h2>Webs recordadas</h2>
          <p>Nombre, tipo e idioma que se aplican automáticamente a los enlaces de cada web.</p>
          <ul className="list-plain">
            {Object.entries(rules).map(([d, r]) => (
              <li key={d} className="card-row">
                <div>
                  <strong>{d}</strong>
                  <div className="sub">
                    {r.provider}, {KIND_LABEL[r.kind].toLowerCase()}
                    {r.lang ? `, ${r.lang === 'es' ? 'español' : r.lang === 'en' ? 'inglés' : r.lang}` : ''}
                  </div>
                </div>
                <div className="btns">
                  <button
                    type="button"
                    className="small-btn"
                    onClick={async () => {
                      const next = { ...rules };
                      delete next[d];
                      setRules(next);
                      await dbSet('sourceRules', next);
                    }}
                  >
                    Olvidar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
