/**
 * Datos en tiempo real desde la API pública de ESPN (site.api.espn.com).
 * No es una API documentada oficialmente: si falla o cambia, la app vuelve a la
 * demo y lo indica. Solo se leen datos deportivos (calendario, marcadores,
 * clasificaciones); nunca vídeo.
 */
import { COMPETITIONS, type Competition } from '../../data/competitions';
import type { Entry, MatchStatus, SourceKind, Team } from '../types';
import { urlKey } from '../url';
import { hash } from '../normalize';

export const API = 'https://site.api.espn.com/apis';

export async function getJson<T = unknown>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Ejecuta tareas con concurrencia limitada; devuelve resultados o errores sin romper el lote. */
export async function pool<T>(tasks: (() => Promise<T>)[], n = 4): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = new Array(tasks.length);
  let i = 0;
  const worker = async () => {
    while (i < tasks.length) {
      const k = i++;
      try {
        out[k] = { status: 'fulfilled', value: await tasks[k]() };
      } catch (reason) {
        out[k] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, worker));
  return out;
}

/* ------------------------------------------------------------------ */
/* Tipos mínimos de la respuesta                                       */
/* ------------------------------------------------------------------ */

interface EspnTeam {
  id?: string;
  displayName?: string;
  name?: string;
  shortDisplayName?: string;
  abbreviation?: string;
  color?: string;
  alternateColor?: string;
  logo?: string;
  logos?: { href: string; rel?: string[] }[];
}

interface EspnCompetitor {
  homeAway: 'home' | 'away';
  score?: string | { value?: number; displayValue?: string };
  team: EspnTeam;
  records?: { summary?: string }[];
}

export interface EspnEvent {
  id: string;
  date: string;
  name?: string;
  links?: { rel?: string[]; href?: string }[];
  week?: { number?: number };
  season?: { type?: number; slug?: string; year?: number };
  status: { period?: number; displayClock?: string; type: { name?: string; state?: 'pre' | 'in' | 'post'; shortDetail?: string; detail?: string } };
  competitions: {
    competitors: EspnCompetitor[];
    venue?: { fullName?: string; address?: { city?: string; country?: string } };
    broadcasts?: { names?: string[] }[];
    notes?: { headline?: string }[];
  }[];
}

export interface EspnScoreboard {
  events?: EspnEvent[];
  season?: { type?: number; year?: number };
  week?: { number?: number };
  leagues?: { name?: string; logos?: { href: string; rel?: string[] }[]; calendar?: (string | { label?: string; entries?: { startDate?: string; value?: string }[] })[] }[];
}

/* ------------------------------------------------------------------ */
/* Conversión a emisiones                                              */
/* ------------------------------------------------------------------ */

const hex = (c?: string) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace('#', '')}` : null);

export function espnTeam(t: EspnTeam): Team {
  const name = t.displayName || t.name || t.shortDisplayName || 'Equipo';
  const c1 = hex(t.color);
  const c2 = hex(t.alternateColor);
  const logo = t.logo || t.logos?.find((l) => !l.rel?.includes('dark'))?.href || t.logos?.[0]?.href;
  return {
    name,
    short: (t.abbreviation || name.slice(0, 3)).toUpperCase().slice(0, 4),
    colors: c1 ? [c1, c2 && c2.toLowerCase() !== c1.toLowerCase() ? c2 : '#ffffff'] : undefined,
    logo: logo && logo.startsWith('https://') ? logo : undefined,
  };
}

const ordinal = (n: number) => (n === 1 || n === 3 ? `${n}.er` : `${n}.º`);

const ROUNDS: Record<string, string> = {
  'round-of-128': 'Primera ronda',
  'round-of-64': 'Segunda ronda',
  'round-of-32': 'Dieciseisavos',
  'round-of-16': 'Octavos',
  quarterfinals: 'Cuartos',
  'quarter-finals': 'Cuartos',
  semifinals: 'Semifinales',
  'semi-finals': 'Semifinales',
  final: 'Final',
  'league-phase': 'Fase liga',
  'knockout-round-playoffs': 'Playoff',
  'knockout-playoffs': 'Playoff',
};

const NFL_POST: Record<number, string> = { 1: 'Ronda de comodines', 2: 'Ronda divisional', 3: 'Final de conferencia', 4: 'Pro Bowl', 5: 'Super Bowl' };

const ROUND_WORDS: [RegExp, string][] = [
  [/^first round$/i, 'Primera ronda'],
  [/^second round$/i, 'Segunda ronda'],
  [/^third round$/i, 'Tercera ronda'],
  [/^round of 32$/i, 'Dieciseisavos'],
  [/^round of 16$/i, 'Octavos'],
  [/^quarter-?finals?$/i, 'Cuartos'],
  [/^semi-?finals?$/i, 'Semifinales'],
  [/^final$/i, 'Final'],
  [/^league phase$/i, 'Fase liga'],
  [/^knockout (round )?play-?offs?$/i, 'Playoff'],
];

/** Traduce rondas («Second Round», «Quarterfinals, 1st Leg») al español. */
export function translateRound(text: string): string {
  const [main, ...rest] = text.split(/\s*[,-]\s*/);
  const hit = ROUND_WORDS.find(([re]) => re.test(main.trim()));
  const leg = rest.join(' ').match(/(1st|2nd|first|second)\s+leg/i);
  const base = hit ? hit[1] : text;
  return leg ? `${base}, ${/1st|first/i.test(leg[1]) ? 'ida' : 'vuelta'}` : base;
}

function roundOf(ev: EspnEvent): string | undefined {
  const raw = ev.competitions[0]?.notes?.[0]?.headline;
  const note = raw ? translateRound(raw) : undefined;
  const slug = ev.season?.slug;
  if (slug && ROUNDS[slug]) return ROUNDS[slug];
  if (note) return note;
  if (slug && !/regular|season/.test(slug)) return translateRound(slug.replace(/-/g, ' '));
  return undefined;
}

function statusOf(ev: EspnEvent, sport: 'nfl' | 'futbol'): { status: MatchStatus; clock?: string } {
  const t = ev.status.type;
  const name = t.name ?? '';
  if (/POSTPONED/.test(name)) return { status: 'scheduled', clock: 'Aplazado' };
  if (/CANCELED|CANCELLED/.test(name)) return { status: 'scheduled', clock: 'Cancelado' };
  if (t.state === 'post') {
    const d = t.shortDetail ?? '';
    return { status: 'final', clock: /OT/.test(d) ? 'Final (prórroga)' : /Pen/i.test(d) ? 'Final (penaltis)' : /AET/.test(d) ? 'Final (prórroga)' : undefined };
  }
  if (t.state === 'in') {
    if (/HALFTIME/.test(name)) return { status: 'live', clock: 'Descanso' };
    if (sport === 'nfl') {
      const p = ev.status.period ?? 1;
      if (/END_PERIOD/.test(name)) return { status: 'live', clock: `Fin del ${ordinal(p)} cuarto` };
      return { status: 'live', clock: p > 4 ? `Prórroga ${ev.status.displayClock ?? ''}`.trim() : `${ordinal(p)} cuarto ${ev.status.displayClock ?? ''}`.trim() };
    }
    const m = (ev.status.displayClock ?? t.shortDetail ?? '').match(/(\d{1,3})'?(?:\s*\+\s*(\d+))?/);
    return { status: 'live', clock: m ? `Min ${m[1]}${m[2] ? `+${m[2]}` : ''}` : 'En juego' };
  }
  return { status: 'scheduled' };
}

const score = (c?: EspnCompetitor) => {
  const v = typeof c?.score === 'object' ? (c?.score?.value ?? Number(c?.score?.displayValue)) : Number(c?.score);
  return Number.isFinite(v) ? Math.max(0, Math.round(v as number)) : 0;
};

/** Un partido de ESPN → una emisión por cada proveedor oficial sugerido (o una sin fuente). */
export function eventToEntries(ev: EspnEvent, comp: Competition): Entry[] {
  const c = ev.competitions?.[0];
  const home = c?.competitors?.find((x) => x.homeAway === 'home');
  const away = c?.competitors?.find((x) => x.homeAway === 'away');
  if (!c || !home || !away) return [];
  const { status, clock } = statusOf(ev, comp.sport);
  let competition = comp.name;
  if (comp.kind === 'nfl') {
    const w = ev.week?.number;
    competition = ev.season?.type === 3 ? `NFL ${NFL_POST[w ?? 0] ?? 'Playoffs'}` : w ? `NFL Semana ${w}` : 'NFL';
  }
  const round = comp.kind === 'nfl' ? undefined : roundOf(ev);
  const base: Omit<Entry, 'key'> = {
    sport: comp.sport,
    competition: round && comp.kind !== 'league' ? `${comp.name}, ${round}` : competition,
    home: espnTeam(home.team),
    away: espnTeam(away.team),
    start: new Date(ev.date).toISOString(),
    status,
    score: status === 'scheduled' ? undefined : { home: score(home), away: score(away) },
    clock,
    originId: `espn:${ev.id}`,
    venue: c.venue?.fullName,
    city: c.venue?.address?.city,
    tv: [...new Set((c.broadcasts ?? []).flatMap((b) => b.names ?? []))].join(', ') || undefined,
    comp: comp.id,
    round,
    addedAt: '2000-01-01T00:00:00.000Z',
  };
  const list: { kind: SourceKind; provider: string; url: string; lang?: string; origin: string }[] = comp.sources.map((s) => ({
    ...s,
    origin: 'Proveedor oficial sugerido',
  }));
  if (status !== 'scheduled') {
    // Partido jugado o en juego: resumen en el canal oficial y ficha de ESPN.
    if (comp.youtube) {
      const q = `${base.home.name} ${base.away.name} ${comp.highlightsWord ?? 'highlights'}`;
      list.unshift({ kind: 'external', provider: `Resumen en YouTube (@${comp.youtube})`, url: `https://www.youtube.com/@${comp.youtube}/search?query=${encodeURIComponent(q)}`, lang: comp.highlightsWord === 'resumen' ? 'es' : 'en', origin: 'Canal oficial de la competición' });
    }
    const web = ev.links?.find((l) => l.rel?.includes('summary') || l.rel?.includes('desktop'))?.href;
    if (web && web.startsWith('https://')) list.push({ kind: 'external', provider: 'Jugadas y estadísticas en ESPN', url: web, lang: 'en', origin: 'ESPN' });
  }
  if (!list.length) return [{ ...base, key: `espn:${ev.id}|-` }];
  return list.map((s) => {
    const source = { id: 's-' + hash(urlKey(s.url)), kind: s.kind, provider: s.provider, url: s.url, lang: s.lang, origin: s.origin };
    return { ...base, source, key: `espn:${ev.id}|${urlKey(s.url)}` };
  });
}

/* ------------------------------------------------------------------ */
/* Carga por competición                                               */
/* ------------------------------------------------------------------ */

const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, '');

function calendarDates(sb: EspnScoreboard): string[] {
  const cal = sb.leagues?.[0]?.calendar ?? [];
  const out: string[] = [];
  for (const c of cal) {
    if (typeof c === 'string') out.push(c);
    else for (const e of c.entries ?? []) if (e.startDate) out.push(e.startDate);
  }
  return out;
}

export interface CompLoad {
  comp: Competition;
  events: EspnEvent[];
  logo?: string;
  /** Hay partidos en juego: conviene refrescar a menudo. */
  hasLive: boolean;
  nfl?: { week: number; seasonType: number; year: number };
}

export async function loadCompetition(comp: Competition, now = Date.now(), signal?: AbortSignal): Promise<CompLoad> {
  const base = `${API}/site/v2/sports/${comp.path}/scoreboard`;
  const sb = await getJson<EspnScoreboard>(base, signal);
  const events = new Map<string, EspnEvent>((sb.events ?? []).map((e) => [e.id, e]));
  const extra: string[] = [];
  let nfl: CompLoad['nfl'];
  if (comp.kind === 'nfl') {
    const week = sb.week?.number ?? 1;
    const seasonType = sb.season?.type ?? 2;
    const year = sb.season?.year ?? new Date(now).getFullYear();
    nfl = { week, seasonType, year };
    if (seasonType === 2 && week < 18) extra.push(`${base}?seasontype=2&week=${week + 1}&dates=${year}`);
    if (seasonType === 2 && week === 18) extra.push(`${base}?seasontype=3&week=1&dates=${year}`);
    if (seasonType === 3 && week < 5) extra.push(`${base}?seasontype=3&week=${week + 1}&dates=${year}`);
    if (week > 1) extra.push(`${base}?seasontype=${seasonType}&week=${week - 1}&dates=${year}`);
  } else {
    // Próximos días con partido y el último con resultados, según el calendario de la competición.
    const startToday = new Date(now);
    startToday.setUTCHours(0, 0, 0, 0);
    const dates = [...new Set(calendarDates(sb).map(ymd))].sort();
    const today = ymd(startToday.toISOString());
    const shown = new Set((sb.events ?? []).map((e) => ymd(new Date(e.date).toISOString())));
    const next = dates.filter((d) => d > today && !shown.has(d)).slice(0, 3);
    const prev = dates.filter((d) => d < today && !shown.has(d)).slice(-2);
    for (const d of [...prev, ...next]) extra.push(`${base}?dates=${d}`);
  }
  const results = await pool(extra.map((u) => () => getJson<EspnScoreboard>(u, signal)), 3);
  for (const r of results) if (r.status === 'fulfilled') for (const e of r.value.events ?? []) events.set(e.id, e);
  const logos = sb.leagues?.[0]?.logos ?? [];
  const logo = logos.find((l) => l.rel?.includes('dark'))?.href ?? logos[0]?.href;
  const list = [...events.values()];
  return { comp, events: list, logo, hasLive: list.some((e) => e.status?.type?.state === 'in'), nfl };
}

export interface LiveBundle {
  entries: Entry[];
  logos: Record<string, string>;
  failed: string[];
  liveComps: string[];
  nfl?: CompLoad['nfl'];
}

export async function loadAll(comps = COMPETITIONS, signal?: AbortSignal): Promise<LiveBundle> {
  const settled = await pool(comps.map((c) => () => loadCompetition(c, Date.now(), signal)), 4);
  const out: LiveBundle = { entries: [], logos: {}, failed: [], liveComps: [] };
  settled.forEach((r, i) => {
    const comp = comps[i];
    if (r.status !== 'fulfilled') {
      out.failed.push(comp.id);
      return;
    }
    if (r.value.logo) out.logos[comp.id] = r.value.logo;
    if (r.value.hasLive) out.liveComps.push(comp.id);
    if (r.value.nfl) out.nfl = r.value.nfl;
    for (const ev of r.value.events) out.entries.push(...eventToEntries(ev, comp));
  });
  return out;
}
