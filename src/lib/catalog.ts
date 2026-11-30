import { canonicalTeam, hash, plain, similar, slug, teamKey } from './normalize';
import type { Correction, Doubt, Entry, Match, MatchStatus, Source, SourceKind, Sport, Team, VideoFormat } from './types';
import { checkUrl, guessFormat, toEmbedUrl, urlKey } from './url';

export const SCHEMA = 'tele90.catalog';
export const SCHEMA_VERSION = 1;

const HOUR = 3600_000;
const SAME_WINDOW = 3 * HOUR;
const DOUBT_WINDOW = 36 * HOUR;
const STATUS_RANK: Record<MatchStatus, number> = { scheduled: 0, live: 1, final: 2 };

/* ------------------------------------------------------------------ */
/* Lectura y validación                                                */
/* ------------------------------------------------------------------ */

export interface RawSource {
  kind?: string;
  provider?: string;
  url?: string;
  lang?: string;
  format?: string;
}

export interface RawEntry {
  sport?: string;
  competition?: string;
  home?: string | Partial<Team>;
  away?: string | Partial<Team>;
  start?: string;
  status?: string;
  score?: { home?: number; away?: number };
  clock?: string;
  originId?: string;
  venue?: string;
  demo?: boolean;
  sources?: RawSource[];
  source?: RawSource;
}

export interface ParseResult {
  entries: Entry[];
  favorites: string[];
  corrections: Correction[];
  errors: string[];
}

const text = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

function sigOf(sport: Sport, home: string, away: string, start: string) {
  const keys = [teamKey(sport, home), teamKey(sport, away)].sort();
  const t = Math.round(new Date(start).getTime() / (15 * 60000));
  return `${sport}|${keys.join('~')}|${t}`;
}

export const entrySig = (e: Entry) => sigOf(e.sport, e.home.name, e.away.name, e.start);

function parseTeam(v: unknown, sport: Sport): Team | null {
  if (typeof v === 'string') {
    const name = text(v, 60);
    return name ? canonicalTeam(sport, { name }) : null;
  }
  if (v && typeof v === 'object') {
    const o = v as Partial<Team>;
    const name = text(o.name, 60);
    if (!name) return null;
    const team = canonicalTeam(sport, { name, short: text(o.short, 4) || undefined });
    const hex = /^#[0-9a-f]{6}$/i;
    if (Array.isArray(o.colors) && o.colors.length === 2 && o.colors.every((c) => typeof c === 'string' && hex.test(c))) team.colors = [o.colors[0], o.colors[1]];
    const logo = o.logo ? checkUrl(o.logo) : null;
    if (logo?.ok) team.logo = logo.url;
    return team;
  }
  return null;
}

export function parseSource(raw: RawSource, origin: string, allowRelative: boolean): Source | string {
  const kinds: SourceKind[] = ['video', 'embed', 'external'];
  const kind = (kinds.includes(raw.kind as SourceKind) ? raw.kind : 'external') as SourceKind;
  const check = checkUrl(raw.url, { allowRelative: allowRelative && kind === 'video' });
  if (!check.ok) return `Fuente «${text(raw.provider, 40) || 'sin nombre'}»: ${check.reason}`;
  const url = kind === 'embed' ? toEmbedUrl(check.url) : check.url;
  const formats: VideoFormat[] = ['hls', 'mp4', 'webm', 'auto'];
  const format = kind === 'video' ? (formats.includes(raw.format as VideoFormat) ? (raw.format as VideoFormat) : guessFormat(url)) : undefined;
  return {
    id: 's-' + hash(urlKey(url)),
    kind,
    provider: text(raw.provider, 60) || 'Proveedor sin nombre',
    url,
    lang: text(raw.lang, 12) || undefined,
    format,
    origin,
  };
}

/** Convierte una entrada importada en una o varias emisiones (una por fuente). */
export function expandEntry(raw: RawEntry, origin: string, now = new Date(), allowRelative = false): { entries: Entry[]; errors: string[] } {
  const errors: string[] = [];
  const sport: Sport | null = raw.sport === 'nfl' || raw.sport === 'futbol' ? raw.sport : null;
  if (!sport) return { entries: [], errors: ['Deporte desconocido: usa «nfl» o «futbol».'] };
  const home = parseTeam(raw.home, sport);
  const away = parseTeam(raw.away, sport);
  if (!home || !away) return { entries: [], errors: ['Faltan los equipos.'] };
  const startMs = typeof raw.start === 'string' ? Date.parse(raw.start) : NaN;
  if (!Number.isFinite(startMs)) return { entries: [], errors: [`${home.name} – ${away.name}: fecha no válida.`] };
  const start = new Date(startMs).toISOString();
  const status = (['scheduled', 'live', 'final'] as MatchStatus[]).includes(raw.status as MatchStatus) ? (raw.status as MatchStatus) : undefined;
  const score =
    raw.score && Number.isInteger(raw.score.home) && Number.isInteger(raw.score.away)
      ? { home: Math.max(0, Math.min(999, raw.score.home!)), away: Math.max(0, Math.min(999, raw.score.away!)) }
      : undefined;
  const base = {
    sport,
    competition: text(raw.competition, 80) || (sport === 'nfl' ? 'NFL' : 'Fútbol'),
    home,
    away,
    start,
    status,
    score,
    clock: text(raw.clock, 30) || undefined,
    originId: text(raw.originId, 120) || undefined,
    venue: text(raw.venue, 80) || undefined,
    demo: raw.demo === true && origin === 'Demo' ? true : undefined,
    addedAt: now.toISOString(),
  };
  const sig = sigOf(sport, home.name, away.name, start);
  const rawSources = [...(Array.isArray(raw.sources) ? raw.sources : []), ...(raw.source ? [raw.source] : [])].slice(0, 50);
  const out: Entry[] = [];
  for (const rs of rawSources) {
    const s = parseSource(rs ?? {}, origin, allowRelative);
    if (typeof s === 'string') errors.push(`${home.short}–${away.short}: ${s}`);
    else out.push({ ...base, source: s, key: `${base.originId ?? sig}|${urlKey(s.url)}` });
  }
  if (out.length === 0) out.push({ ...base, key: `${base.originId ?? sig}|-` });
  return { entries: out, errors };
}

/** Lee un catálogo JSON versionado. Nunca interpreta HTML: todo se trata como texto. */
export function parseCatalog(input: string | unknown, origin: string, opts: { allowRelative?: boolean; now?: Date } = {}): ParseResult {
  const res: ParseResult = { entries: [], favorites: [], corrections: [], errors: [] };
  let data: unknown = input;
  if (typeof input === 'string') {
    if (input.length > 5_000_000) return { ...res, errors: ['El archivo supera 5 MB.'] };
    try {
      data = JSON.parse(input);
    } catch {
      return { ...res, errors: ['El archivo no es JSON válido.'] };
    }
  }
  if (!data || typeof data !== 'object') return { ...res, errors: ['Formato desconocido.'] };
  const doc = data as Record<string, unknown>;
  if (doc.schema !== SCHEMA) return { ...res, errors: [`Falta "schema": "${SCHEMA}".`] };
  if (typeof doc.version !== 'number' || doc.version > SCHEMA_VERSION) {
    return { ...res, errors: [`Versión de esquema no compatible (esta app lee hasta la ${SCHEMA_VERSION}).`] };
  }
  const list = Array.isArray(doc.entries) ? doc.entries : [];
  if (list.length > 5000) res.errors.push('Solo se leen las primeras 5000 entradas.');
  for (const raw of list.slice(0, 5000)) {
    const { entries, errors } = expandEntry((raw ?? {}) as RawEntry, origin, opts.now, opts.allowRelative);
    res.entries.push(...entries);
    res.errors.push(...errors);
  }
  if (Array.isArray(doc.favorites)) res.favorites = doc.favorites.filter((f): f is string => typeof f === 'string').slice(0, 2000);
  if (Array.isArray(doc.corrections)) {
    for (const c of doc.corrections as Correction[]) {
      if (c && (c.type === 'merge' || c.type === 'split') && typeof c.a === 'string' && typeof c.b === 'string') {
        const aliases = Array.isArray(c.aliases)
          ? c.aliases.filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string')
          : undefined;
        res.corrections.push({ type: c.type, a: c.a.slice(0, 200), b: c.b.slice(0, 200), aliases, at: typeof c.at === 'string' ? c.at : new Date().toISOString() });
      }
    }
  }
  return res;
}

/** Añade emisiones sin duplicar. Reimportar el mismo catálogo no cambia nada. */
export function addEntries(existing: Entry[], incoming: Entry[]) {
  const byKey = new Map(existing.map((e) => [e.key, e]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const e of incoming) {
    const prev = byKey.get(e.key);
    if (!prev) {
      byKey.set(e.key, e);
      added++;
      continue;
    }
    const next: Entry = {
      ...prev,
      status: e.status ?? prev.status,
      score: e.score ?? prev.score,
      clock: e.clock ?? prev.clock,
      source: prev.source && e.source ? { ...prev.source, lang: e.source.lang ?? prev.source.lang, provider: e.source.provider || prev.source.provider } : prev.source,
    };
    if (JSON.stringify(next) !== JSON.stringify(prev)) {
      byKey.set(e.key, next);
      updated++;
    } else unchanged++;
  }
  return { entries: [...byKey.values()], added, updated, unchanged };
}

/* ------------------------------------------------------------------ */
/* Agrupación                                                          */
/* ------------------------------------------------------------------ */

interface Norm {
  e: Entry;
  hk: string;
  ak: string;
  t: number;
  sig: string;
}

interface Group {
  items: Norm[];
  sport: Sport;
  originIds: Set<string>;
  sigs: Set<string>;
  keys: [string, string];
  t: number;
}

const pairKey = (a: string, b: string) => [a, b].sort().join('~');

export function learnedAliases(corrections: Correction[]) {
  const map = new Map<string, string>();
  for (const c of corrections) if (c.type === 'merge') for (const [from, to] of c.aliases ?? []) map.set(from, to);
  return map;
}

export function buildCatalog(entries: Entry[], corrections: Correction[]): { matches: Match[]; doubts: Doubt[] } {
  const learned = learnedAliases(corrections);
  const linked = (set: Set<string>, a: string, b: string) => set.has(`${a}::${b}`) || set.has(`${b}::${a}`);
  const merges = new Set(corrections.filter((c) => c.type === 'merge').map((c) => `${c.a}::${c.b}`));
  const splits = new Set(corrections.filter((c) => c.type === 'split').map((c) => `${c.a}::${c.b}`));

  const norm: Norm[] = entries
    .map((e) => ({
      e,
      hk: teamKey(e.sport, e.home.name, learned),
      ak: teamKey(e.sport, e.away.name, learned),
      t: Date.parse(e.start),
      sig: sigOf(e.sport, e.home.name, e.away.name, e.start),
    }))
    .sort((x, y) => Number(!!y.e.demo) - Number(!!x.e.demo) || x.e.addedAt.localeCompare(y.e.addedAt));

  const groups: Group[] = [];
  for (const n of norm) {
    const g = groups.find((g) => {
      if (g.sport !== n.e.sport) return false;
      if (n.e.originId && g.originIds.has(n.e.originId)) return true;
      if (g.sigs.has(n.sig)) return true;
      const splitWith = [...g.sigs].some((s) => linked(splits, s, n.sig));
      if (splitWith) return false;
      if ([...g.sigs].some((s) => linked(merges, s, n.sig))) return true;
      return pairKey(...g.keys) === pairKey(n.hk, n.ak) && Math.abs(g.t - n.t) <= SAME_WINDOW;
    });
    if (g) {
      g.items.push(n);
      g.sigs.add(n.sig);
      if (n.e.originId) g.originIds.add(n.e.originId);
    } else {
      groups.push({ items: [n], sport: n.e.sport, originIds: new Set(n.e.originId ? [n.e.originId] : []), sigs: new Set([n.sig]), keys: [n.hk, n.ak], t: n.t });
    }
  }

  // Uniones manuales entre grupos ya formados.
  for (const c of corrections.filter((c) => c.type === 'merge')) {
    const ga = groups.find((g) => g.sigs.has(c.a));
    const gb = groups.find((g) => g.sigs.has(c.b));
    if (ga && gb && ga !== gb) {
      ga.items.push(...gb.items);
      gb.sigs.forEach((s) => ga.sigs.add(s));
      gb.originIds.forEach((s) => ga.originIds.add(s));
      groups.splice(groups.indexOf(gb), 1);
    }
  }

  const matches = groups.map(toMatch);

  const doubts: Doubt[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i];
      const b = groups[j];
      if (a.sport !== b.sport) continue;
      if ([...a.sigs].some((s) => [...b.sigs].some((t) => linked(splits, s, t)))) continue;
      const dt = Math.abs(a.t - b.t);
      const samePair = pairKey(...a.keys) === pairKey(...b.keys);
      let reason = '';
      if (samePair && dt <= DOUBT_WINDOW) reason = `Mismos equipos con ${Math.round(dt / HOUR)} h de diferencia`;
      else if (dt <= SAME_WINDOW) {
        const [a1, a2] = a.keys;
        const [b1, b2] = b.keys;
        const direct = similar(a1, b1) && similar(a2, b2);
        const crossed = similar(a1, b2) && similar(a2, b1);
        if (direct || crossed) reason = 'Nombres de equipo parecidos a la misma hora';
      }
      if (reason) doubts.push({ a: matches[i], b: matches[j], reason });
    }
  }
  return { matches, doubts };
}

function toMatch(g: Group): Match {
  const first = g.items[0].e;
  const oid = g.items.map((n) => n.e.originId).find(Boolean);
  const id = oid ? slug(oid) : 'm-' + hash(g.items[0].sig);
  let best: Entry = first;
  for (const { e } of g.items) {
    if (e.status && STATUS_RANK[e.status] > STATUS_RANK[best.status ?? 'scheduled']) best = e;
  }
  const scored = g.items.map((n) => n.e).filter((e) => e.score && (e.status ?? 'scheduled') === (best.status ?? 'scheduled'));
  const scoreFrom = scored.sort((a, b) => b.addedAt.localeCompare(a.addedAt))[0];
  const seen = new Set<string>();
  const sources: Source[] = [];
  for (const { e } of g.items) {
    if (!e.source) continue;
    const k = urlKey(e.source.url);
    if (seen.has(k)) continue;
    seen.add(k);
    sources.push(e.source);
  }
  return {
    id,
    sport: g.sport,
    competition: g.items.map((n) => n.e.competition).find(Boolean) ?? '',
    home: first.home,
    away: first.away,
    start: first.start,
    status: best.status ?? 'scheduled',
    score: scoreFrom?.score,
    clock: scoreFrom?.clock ?? best.clock,
    demo: g.items.every((n) => n.e.demo),
    venue: g.items.map((n) => n.e.venue).find(Boolean),
    comp: g.items.map((n) => n.e.comp).find(Boolean),
    city: g.items.map((n) => n.e.city).find(Boolean),
    tv: g.items.map((n) => n.e.tv).find(Boolean),
    round: g.items.map((n) => n.e.round).find(Boolean),
    live: g.items.some((n) => n.e.originId?.startsWith('espn:')),
    originIds: [...g.originIds],
    signatures: [...g.sigs],
    teamKeys: [g.items[0].hk, g.items[0].ak],
    sources,
  };
}

/** Corrección «unir»: además recuerda los alias para próximas importaciones. */
export function mergeCorrection(a: Match, b: Match): Correction {
  const aliases: [string, string][] = [];
  const [a1, a2] = a.teamKeys;
  const [b1, b2] = b.teamKeys;
  const crossed = (similar(a1, b2) || similar(a2, b1)) && !(similar(a1, b1) || similar(a2, b2));
  const pairs: [string, string][] = crossed ? [[b2, a1], [b1, a2]] : [[b1, a1], [b2, a2]];
  for (const [from, to] of pairs) if (from !== to) aliases.push([`${a.sport}|${from}`, to]);
  return { type: 'merge', a: a.signatures[0], b: b.signatures[0], aliases, at: new Date().toISOString() };
}

export function splitCorrection(a: Match, b: Match): Correction {
  return { type: 'split', a: a.signatures[0], b: b.signatures[0], at: new Date().toISOString() };
}

/** Exportación con esquema versionado. Solo incluye el catálogo personal (no la demo). */
export function exportCatalog(entries: Entry[], favorites: string[], corrections: Correction[]) {
  const grouped = new Map<string, { raw: RawEntry; sources: RawSource[] }>();
  for (const e of entries.filter((e) => !e.demo)) {
    const id = e.key.split('|').slice(0, -1).join('|');
    let item = grouped.get(id);
    if (!item) {
      item = {
        raw: {
          sport: e.sport,
          competition: e.competition,
          home: e.home,
          away: e.away,
          start: e.start,
          status: e.status,
          score: e.score,
          clock: e.clock,
          originId: e.originId,
          venue: e.venue,
        },
        sources: [],
      };
      grouped.set(id, item);
    }
    if (e.source) item.sources.push({ kind: e.source.kind, provider: e.source.provider, url: e.source.url, lang: e.source.lang, format: e.source.format });
  }
  return {
    schema: SCHEMA,
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    entries: [...grouped.values()].map(({ raw, sources }) => ({ ...raw, sources })),
    favorites,
    corrections,
  };
}

export { plain };
