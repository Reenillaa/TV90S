/**
 * Probabilidades por simulación (Monte Carlo). Es una estimación propia:
 * - NFL: calendario real que queda, fuerza por diferencia de puntos por partido,
 *   formato de playoffs (4 campeones de división + 3 comodines por conferencia)
 *   y desempates simplificados (victorias y, después, fuerza).
 * - Fútbol: puntos esperados por rendimiento (puntos y goles por partido),
 *   sin calendario ni enfrentamientos directos.
 */

export interface NflTeamIn {
  id: string;
  conf: string;
  division: string;
  wins: number;
  losses: number;
  ties: number;
  pf: number;
  pa: number;
}

export interface NflOdds {
  playoff: number;
  division: number;
  bye: number;
  avgWins: number;
  /** Victorias finales con las que entra en playoffs la mitad de las veces y 9 de cada 10. */
  need?: Need;
}

/** Umbrales de una meta: con p50 se consigue la mitad de las veces; con p90, 9 de cada 10. */
export interface Need {
  p50?: number;
  p90?: number;
}

/**
 * A partir de un histograma (cuántas simulaciones acabaron con k y en cuántas se
 * cumplió la meta), el mínimo k con el que la meta sale al menos con probabilidad q.
 */
function threshold(hist: Float64Array, made: Float64Array, q: number, minSamples: number): number | undefined {
  for (let k = 0; k < hist.length; k++) if (hist[k] >= minSamples && made[k] / hist[k] >= q) return k;
  return undefined;
}
const needOf = (hist: Float64Array, made: Float64Array, minSamples: number, scale = 1): Need => {
  const a = threshold(hist, made, 0.5, minSamples);
  const b = threshold(hist, made, 0.9, minSamples);
  return { p50: a === undefined ? undefined : a / scale, p90: b === undefined ? undefined : b / scale };
};

/** Normal estándar (Box-Muller) a partir de un generador uniforme. */
function gauss(rand: () => number) {
  const u = Math.max(1e-9, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Generador pseudoaleatorio con semilla: mismos datos, mismo resultado. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function simulateNfl(teams: NflTeamIn[], remaining: { home: string; away: string }[], runs = 10000): Map<string, NflOdds> {
  const idx = new Map(teams.map((t, i) => [t.id, i]));
  const n = teams.length;
  const rating = teams.map((t) => {
    const gp = t.wins + t.losses + t.ties;
    return (t.pf - t.pa) / (gp + 3);
  });
  const games = remaining
    .map((g) => ({ h: idx.get(g.home), a: idx.get(g.away) }))
    .filter((g): g is { h: number; a: number } => g.h !== undefined && g.a !== undefined);
  const noisy = new Float64Array(n);

  const confs = [...new Set(teams.map((t) => t.conf))];
  const divisions = new Map<string, number[]>();
  teams.forEach((t, i) => divisions.set(t.division, [...(divisions.get(t.division) ?? []), i]));
  const cnt = { playoff: new Float64Array(n), division: new Float64Array(n), bye: new Float64Array(n), wins: new Float64Array(n) };
  const rand = rng(teams.reduce((a, t) => a * 31 + t.wins * 7 + t.pf, 7));
  const wins = new Float64Array(n);
  const key = new Float64Array(n);
  // Histograma de victorias finales (en medias victorias, por los empates) y cuántas acabaron en playoffs.
  const HB = 2 * 20 + 2;
  const hist = Array.from({ length: n }, () => new Float64Array(HB));
  const made = Array.from({ length: n }, () => new Float64Array(HB));
  const inPo = new Uint8Array(n);

  for (let r = 0; r < runs; r++) {
    // La fuerza real de cada equipo es incierta: se perturba en cada simulación.
    for (let i = 0; i < n; i++) {
      wins[i] = teams[i].wins + teams[i].ties * 0.5;
      noisy[i] = rating[i] + gauss(rand) * 3;
    }
    for (const g of games) {
      const p = 1 / (1 + Math.exp(-(noisy[g.h] - noisy[g.a] + 1.8) / 7));
      if (rand() < p) wins[g.h]++;
      else wins[g.a]++;
    }
    // Clave de orden: victorias, después fuerza (más un pellizco aleatorio para empates exactos).
    for (let i = 0; i < n; i++) {
      key[i] = wins[i] + rating[i] * 0.001 + rand() * 0.0001;
      cnt.wins[i] += wins[i];
    }
    inPo.fill(0);
    for (const conf of confs) {
      const winners: number[] = [];
      for (const [, members] of divisions) {
        if (teams[members[0]].conf !== conf) continue;
        let best = members[0];
        for (const m of members) if (key[m] > key[best]) best = m;
        winners.push(best);
        cnt.division[best]++;
      }
      winners.sort((a, b) => key[b] - key[a]);
      cnt.bye[winners[0]]++;
      const others: number[] = [];
      for (let i = 0; i < n; i++) if (teams[i].conf === conf && !winners.includes(i)) others.push(i);
      others.sort((a, b) => key[b] - key[a]);
      for (const w of winners) inPo[w] = 1;
      for (const w of others.slice(0, 3)) inPo[w] = 1;
    }
    for (let i = 0; i < n; i++) {
      const k = Math.min(HB - 1, Math.round(wins[i] * 2));
      hist[i][k]++;
      if (inPo[i]) {
        made[i][k]++;
        cnt.playoff[i]++;
      }
    }
  }
  const out = new Map<string, NflOdds>();
  teams.forEach((t, i) =>
    out.set(t.id, {
      playoff: cnt.playoff[i] / runs,
      division: cnt.division[i] / runs,
      bye: cnt.bye[i] / runs,
      avgWins: cnt.wins[i] / runs,
      need: needOf(hist[i], made[i], Math.max(12, runs * 0.002), 2),
    }),
  );
  return out;
}

export interface LeagueTeamIn {
  id: string;
  gp: number;
  pts: number;
  gd: number;
}

export interface LeagueOdds {
  first: number;
  top: number;
  second: number;
  bottom: number;
  avgPts: number;
  /** Puntos finales que suelen bastar para cada meta. */
  need?: { first: Need; top: Need; topSecond: Need; safe: Need };
}

export function simulateLeague(teams: LeagueTeamIn[], totalGames: number, zones: { top: number; second: number; bottom: number }, runs = 10000): Map<string, LeagueOdds> {
  const n = teams.length;
  const rand = rng(teams.reduce((a, t) => a * 31 + t.pts * 3 + t.gp, 11));
  const model = teams.map((t) => {
    const gp = Math.max(1, t.gp);
    const ppg = t.pts / gp;
    const gdpg = t.gd / gp;
    // Mezcla de puntos y goles por partido, con regresión a la media según los partidos jugados.
    const raw = 0.5 * ppg + 0.5 * (1.38 + 0.5 * gdpg);
    const expected = 1.38 + (raw - 1.38) * (t.gp / (t.gp + 20));
    return { expected, left: Math.max(0, totalGames - t.gp) };
  });
  const cnt = { first: new Float64Array(n), top: new Float64Array(n), second: new Float64Array(n), bottom: new Float64Array(n), pts: new Float64Array(n) };
  const final = new Float64Array(n);
  const order = Array.from({ length: n }, (_, i) => i);
  const PB = 3 * Math.max(totalGames, ...teams.map((t) => t.gp)) + 4;
  const mk = () => Array.from({ length: n }, () => new Float64Array(PB));
  const hist = mk();
  const madeFirst = mk();
  const madeTop = mk();
  const madeTop2 = mk();
  const madeSafe = mk();
  const ptsOf = new Int32Array(n);
  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n; i++) {
      let p = teams[i].pts;
      const m = model[i];
      // Fuerza incierta: se perturba en cada simulación.
      const e = Math.min(2.6, Math.max(0.3, m.expected + gauss(rand) * 0.22));
      const pd = 0.26;
      const pw = Math.min(0.86, Math.max(0.02, (e - pd) / 3));
      for (let g = 0; g < m.left; g++) {
        const x = rand();
        if (x < pw) p += 3;
        else if (x < pw + pd) p += 1;
      }
      cnt.pts[i] += p;
      ptsOf[i] = Math.min(PB - 1, p);
      hist[i][ptsOf[i]]++;
      final[i] = p + teams[i].gd * 0.001 + rand() * 0.0001;
    }
    order.sort((a, b) => final[b] - final[a]);
    for (let pos = 0; pos < n; pos++) {
      const i = order[pos];
      const k = ptsOf[i];
      if (pos === 0) {
        cnt.first[i]++;
        madeFirst[i][k]++;
      }
      if (pos < zones.top) cnt.top[i]++;
      else if (pos < zones.top + zones.second) cnt.second[i]++;
      if (pos < zones.top) madeTop[i][k]++;
      if (pos < zones.top + zones.second) madeTop2[i][k]++;
      if (zones.bottom && pos >= n - zones.bottom) cnt.bottom[i]++;
      else madeSafe[i][k]++;
    }
  }
  const out = new Map<string, LeagueOdds>();
  const ms = Math.max(12, runs * 0.002);
  teams.forEach((t, i) =>
    out.set(t.id, {
      first: cnt.first[i] / runs,
      top: cnt.top[i] / runs,
      second: cnt.second[i] / runs,
      bottom: cnt.bottom[i] / runs,
      avgPts: cnt.pts[i] / runs,
      need: { first: needOf(hist[i], madeFirst[i], ms), top: needOf(hist[i], madeTop[i], ms), topSecond: needOf(hist[i], madeTop2[i], ms), safe: needOf(hist[i], madeSafe[i], ms) },
    }),
  );
  return out;
}

/**
 * «87 %», «<1 %», «>99 %». Una simulación no demuestra nada matemáticamente:
 * nunca se muestra 0 % ni 100 %.
 */
export function pct(p: number): string {
  if (p < 0.005) return '<1 %';
  if (p > 0.995) return '>99 %';
  return `${Math.round(p * 100)} %`;
}
