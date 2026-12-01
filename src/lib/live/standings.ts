import { useEffect, useState } from 'react';
import { compById, type Competition } from '../../data/competitions';
import { dbGet, dbSet } from '../db';
import { API, espnTeam, getJson, pool, type EspnScoreboard } from './espn';
import { simulateLeague, simulateNfl, type LeagueOdds, type NflOdds } from './odds';
import type { Team } from '../types';

interface EspnStat {
  name?: string;
  type?: string;
  value?: number;
  displayValue?: string;
}
interface EspnEntry {
  team: { id: string; displayName?: string; name?: string; abbreviation?: string; logos?: { href: string; rel?: string[] }[] };
  stats: EspnStat[];
  note?: { color?: string; description?: string; rank?: number };
}
interface EspnGroup {
  name?: string;
  abbreviation?: string;
  standings?: { entries?: EspnEntry[] };
  children?: EspnGroup[];
}

const stat = (e: EspnEntry, ...names: string[]) => {
  for (const n of names) {
    const s = e.stats.find((x) => x.name === n || x.type === n);
    if (s) {
      const v = s.value ?? Number(String(s.displayValue ?? '').replace('+', ''));
      if (Number.isFinite(v)) return v as number;
    }
  }
  return 0;
};
const statText = (e: EspnEntry, name: string) => e.stats.find((x) => x.name === name)?.displayValue;

export interface Row {
  id: string;
  team: Team;
  rank: number;
  gp: number;
  wins: number;
  losses: number;
  ties: number;
  pf: number;
  pa: number;
  pd: number;
  pts: number;
  streak?: string;
  seed?: number;
  note?: string;
  conf?: string;
  division?: string;
}

export interface NflStandings {
  kind: 'nfl';
  rows: Row[];
  odds: Map<string, NflOdds> | null;
  remainingGames: number;
  /** Partidos que le quedan a cada equipo en el calendario usado por la simulación. */
  left?: Record<string, number>;
  season?: number;
  week?: number;
}

export interface Zone {
  from: number;
  to: number;
  label: string;
  tone: 'top' | 'second' | 'third' | 'bottom';
}

export interface LeagueStandings {
  kind: 'league';
  comp: Competition;
  rows: Row[];
  odds: Map<string, LeagueOdds> | null;
  zones: Zone[];
  totalGames: number;
}

export type Standings = NflStandings | LeagueStandings;

function teamOf(e: EspnEntry, colors: Map<string, Team>): Team {
  const base = espnTeam({ ...e.team, logos: e.team.logos });
  const extra = colors.get(e.team.id);
  return { ...base, colors: extra?.colors ?? base.colors, logo: base.logo ?? extra?.logo };
}

async function teamColors(path: string): Promise<Map<string, Team>> {
  try {
    const d = await getJson<{ sports?: { leagues?: { teams?: { team: { id: string } & Record<string, unknown> }[] }[] }[] }>(`${API}/site/v2/sports/${path}/teams`);
    const list = d.sports?.[0]?.leagues?.[0]?.teams ?? [];
    return new Map(list.map(({ team }) => [team.id, espnTeam(team as never)]));
  } catch {
    return new Map();
  }
}

export async function loadNfl(): Promise<NflStandings> {
  const [st, colors, sb] = await Promise.all([
    getJson<EspnGroup & { seasons?: { year?: number }[] }>(`${API}/v2/sports/football/nfl/standings?level=3`),
    teamColors('football/nfl'),
    getJson<EspnScoreboard>(`${API}/site/v2/sports/football/nfl/scoreboard`),
  ]);
  const rows: Row[] = [];
  for (const conf of st.children ?? []) {
    for (const div of conf.children ?? []) {
      for (const e of div.standings?.entries ?? []) {
        const wins = stat(e, 'wins');
        const losses = stat(e, 'losses');
        const ties = stat(e, 'ties');
        rows.push({
          id: e.team.id,
          team: teamOf(e, colors),
          rank: 0,
          gp: wins + losses + ties,
          wins,
          losses,
          ties,
          pf: stat(e, 'pointsFor'),
          pa: stat(e, 'pointsAgainst'),
          pd: stat(e, 'pointDifferential', 'differential'),
          pts: 0,
          streak: statText(e, 'streak'),
          seed: stat(e, 'playoffSeed') || undefined,
          conf: conf.abbreviation ?? conf.name,
          division: (div.name ?? '').replace(/^(AFC|NFC)\s+/, ''),
        });
      }
    }
  }
  // Calendario restante de la fase regular para la simulación.
  const week = sb.week?.number ?? 18;
  const year = sb.season?.year ?? new Date().getFullYear();
  const seasonType = sb.season?.type ?? 2;
  let remaining: { home: string; away: string }[] = [];
  if (seasonType === 2) {
    const weeks = Array.from({ length: Math.max(0, 18 - week + 1) }, (_, i) => week + i);
    const res = await pool(weeks.map((w) => () => getJson<EspnScoreboard>(`${API}/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${w}&dates=${year}`)), 3);
    for (const r of res) {
      if (r.status !== 'fulfilled') continue;
      for (const ev of r.value.events ?? []) {
        if (ev.status?.type?.state === 'post') continue;
        const c = ev.competitions?.[0]?.competitors ?? [];
        const h = c.find((x) => x.homeAway === 'home')?.team.id;
        const a = c.find((x) => x.homeAway === 'away')?.team.id;
        if (h && a) remaining.push({ home: h, away: a });
      }
    }
    // Sin duplicados (la semana actual puede venir dos veces).
    remaining = [...new Map(remaining.map((g) => [`${g.home}-${g.away}`, g])).values()];
  }
  const odds =
    seasonType === 2
      ? simulateNfl(
          rows.map((r) => ({ id: r.id, conf: r.conf ?? '', division: `${r.conf} ${r.division}`, wins: r.wins, losses: r.losses, ties: r.ties, pf: r.pf, pa: r.pa })),
          remaining,
        )
      : null;
  const left: Record<string, number> = {};
  for (const g of remaining) {
    left[g.home] = (left[g.home] ?? 0) + 1;
    left[g.away] = (left[g.away] ?? 0) + 1;
  }
  return { kind: 'nfl', rows, odds, remainingGames: remaining.length, left, season: year, week };
}

function zonesFrom(entries: EspnEntry[], comp: Competition): Zone[] {
  const n = entries.length;
  const byRank = [...entries].sort((a, b) => stat(a, 'rank') - stat(b, 'rank'));
  const desc = (i: number) => byRank[i]?.note?.description ?? '';
  const run = (from: number, test: (d: string) => boolean, dir: 1 | -1) => {
    let k = 0;
    for (let i = from; i >= 0 && i < n && test(desc(i)); i += dir) k++;
    return k;
  };
  const z = comp.zones;
  let top = run(0, (d) => /champions|round of 16|knockout/i.test(d) && !/qualif|playoff/i.test(d), 1) || z?.top || 0;
  if (comp.kind === 'ucl') top = z?.top ?? 8;
  const second = comp.kind === 'ucl' ? (z?.second ?? 16) : run(top, (d) => /europa(?! conference)|playoff/i.test(d), 1) || z?.second || 0;
  const third = comp.kind === 'ucl' ? 0 : run(top + second, (d) => /conference/i.test(d), 1);
  const bottom = comp.kind === 'ucl' ? n - top - second : run(n - 1, (d) => /relegat/i.test(d), -1) || z?.bottom || 0;
  const zones: Zone[] = [];
  if (top) zones.push({ from: 1, to: top, label: z?.topLabel ?? 'Champions', tone: 'top' });
  if (second) zones.push({ from: top + 1, to: top + second, label: z?.secondLabel ?? 'Europa League', tone: 'second' });
  if (third) zones.push({ from: top + second + 1, to: top + second + third, label: 'Conference League', tone: 'third' });
  if (bottom > 0) zones.push({ from: n - bottom + 1, to: n, label: z?.bottomLabel ?? 'Descenso', tone: 'bottom' });
  return zones;
}

export async function loadLeague(comp: Competition): Promise<LeagueStandings> {
  const [st, colors] = await Promise.all([getJson<EspnGroup>(`${API}/v2/sports/${comp.path}/standings`), teamColors(comp.path)]);
  const entries = st.children?.[0]?.standings?.entries ?? st.standings?.entries ?? [];
  const rows: Row[] = entries
    .map((e) => ({
      id: e.team.id,
      team: teamOf(e, colors),
      rank: stat(e, 'rank'),
      gp: stat(e, 'gamesPlayed'),
      wins: stat(e, 'wins'),
      losses: stat(e, 'losses'),
      ties: stat(e, 'ties'),
      pf: stat(e, 'pointsFor'),
      pa: stat(e, 'pointsAgainst'),
      pd: stat(e, 'pointDifferential'),
      pts: stat(e, 'points'),
      note: e.note?.description,
    }))
    .sort((a, b) => a.rank - b.rank);
  const zones = zonesFrom(entries, comp);
  const totalGames = comp.kind === 'ucl' ? 8 : 2 * (rows.length - 1);
  const top = zones.find((z) => z.tone === 'top');
  const second = zones.find((z) => z.tone === 'second');
  const bottom = zones.find((z) => z.tone === 'bottom');
  const odds =
    rows.length > 1
      ? simulateLeague(
          rows.map((r) => ({ id: r.id, gp: r.gp, pts: r.pts, gd: r.pd })),
          totalGames,
          { top: top ? top.to : 0, second: second ? second.to - second.from + 1 : 0, bottom: bottom ? bottom.to - bottom.from + 1 : 0 },
        )
      : null;
  return { kind: 'league', comp, rows, odds, zones, totalGames };
}

/* ------------------------------------------------------------------ */

const TTL = 10 * 60_000;
interface CacheEntry {
  at: number;
  data: Standings;
}
const memory = new Map<string, CacheEntry>();

// Los Map no sobreviven a IndexedDB: se guardan como pares.
const pack = (s: Standings) => ({ ...s, odds: s.odds ? [...s.odds.entries()] : null });
const unpack = (s: ReturnType<typeof pack>): Standings => ({ ...(s as unknown as Standings), odds: s.odds ? new Map(s.odds as [string, never][]) : null }) as Standings;

export function useStandings(compId: string) {
  const [state, setState] = useState<{ status: 'loading' | 'ok' | 'error'; data?: Standings; at?: number }>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    const comp = compById(compId);
    if (!comp || comp.kind === 'cup') {
      setState({ status: 'error' });
      return;
    }
    const hit = memory.get(compId);
    if (hit) setState({ status: 'ok', data: hit.data, at: hit.at });
    else setState({ status: 'loading' });
    if (hit && Date.now() - hit.at < TTL) return;
    (async () => {
      const cached = await dbGet<{ at: number; data: ReturnType<typeof pack> }>(`standings:${compId}`);
      if (alive && cached && !hit) setState({ status: 'ok', data: unpack(cached.data), at: cached.at });
      try {
        const data = comp.kind === 'nfl' ? await loadNfl() : await loadLeague(comp);
        if (!alive) return;
        const at = Date.now();
        memory.set(compId, { at, data });
        dbSet(`standings:${compId}`, { at, data: pack(data) });
        setState({ status: 'ok', data, at });
      } catch {
        if (alive) setState((s) => (s.status === 'ok' ? s : { status: 'error' }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [compId]);
  return state;
}
