/**
 * Qué tiene que pasar para que cada equipo se clasifique. Mezcla dos cosas:
 * - Cuentas seguras (matemáticas): con lo que queda, ya está dentro o ya no puede.
 *   Se usan solo victorias o puntos, así que son conservadoras (los desempates
 *   pueden dar una plaza antes de lo que aquí se dice, nunca después).
 * - Lo que sale en las 10.000 simulaciones: cuántas victorias o puntos suelen bastar.
 */
import type { LeagueStandings, NflStandings, Row } from './standings';
import type { Need } from './odds';

export type ScenarioState = 'clinched' | 'eliminated' | 'own' | 'help' | 'long';

export interface Scenario {
  state: ScenarioState;
  /** Frase corta para la etiqueta. */
  tag: string;
  /** Lo que tiene que pasar, en frases sencillas. */
  lines: string[];
  /** Rivales directos: le conviene que pierdan. */
  rivals: Row[];
  /** Meta de la que se habla («playoffs», «Champions», «salvarse»…). */
  goal: string;
}

const NFL_GAMES = 17;
const wl = (n: number) => (Number.isInteger(n) ? `${n}` : n.toLocaleString('es-ES'));
const games = (n: number) => `${n} ${n === 1 ? 'partido' : 'partidos'}`;
const winsTxt = (n: number) => `${wl(n)} ${n === 1 ? 'victoria' : 'victorias'}`;

/* ─────────────── NFL ─────────────── */

export const nflLeft = (data: NflStandings, r: Row) => (data.left ? (data.left[r.id] ?? 0) : Math.max(0, NFL_GAMES - r.gp));

export function nflScenarios(data: NflStandings): Map<string, Scenario> {
  const out = new Map<string, Scenario>();
  const w = (r: Row) => r.wins + r.ties * 0.5;
  const left = (r: Row) => (data.left ? (data.left[r.id] ?? 0) : Math.max(0, NFL_GAMES - r.gp));
  const max = (r: Row) => w(r) + left(r);
  for (const r of data.rows) {
    const conf = data.rows.filter((x) => x.conf === r.conf && x.id !== r.id);
    const div = conf.filter((x) => x.division === r.division);
    const o = data.odds?.get(r.id);
    const L = left(r);
    // Ya no puede: 7 equipos de su conferencia tienen ya más victorias de las que él puede sumar.
    const aheadForever = conf.filter((x) => w(x) > max(r)).length;
    // Ya está: como mucho 2 rivales pueden igualarle (aunque 4 campeones de división peores pasen delante, entra de comodín).
    const canCatch = conf.filter((x) => max(x) >= w(r)).length;
    const divClinched = div.every((x) => max(x) < w(r));
    const divGone = div.some((x) => w(x) > max(r));
    const lines: string[] = [];
    let state: ScenarioState;
    let tag: string;
    if (divClinched || canCatch <= 2) {
      state = 'clinched';
      tag = divClinched ? 'Campeón de división' : 'Clasificado';
      lines.push(divClinched ? 'Ya nadie de su división puede alcanzarle: está en playoffs como campeón de división.' : 'Ya está en playoffs: casi nadie puede alcanzar sus victorias.');
      if (o && o.bye > 0.02 && o.bye < 0.98) lines.push(`Ahora pelea por la ronda libre (el n.º 1 de la conferencia): ${Math.round(o.bye * 100)} % de opciones.`);
    } else if (aheadForever >= 7 || (L === 0 && o && o.playoff < 0.001)) {
      state = 'eliminated';
      tag = 'Eliminado';
      lines.push(`Aunque gane lo que le queda (${winsTxt(max(r))} en total), ya hay 7 equipos de la ${r.conf} por delante.`);
    } else if (!o || data.odds === null) {
      state = 'long';
      tag = 'Sin cálculo';
      lines.push('Fuera de la fase regular no se calculan escenarios.');
    } else {
      const need = o.need ?? {};
      const extra50 = need.p50 !== undefined ? Math.max(0, need.p50 - w(r)) : undefined;
      const extra90 = need.p90 !== undefined ? Math.max(0, need.p90 - w(r)) : undefined;
      const selfMade = extra90 !== undefined && extra90 <= L;
      state = o.playoff < 0.03 ? 'long' : selfMade ? 'own' : 'help';
      tag = state === 'own' ? 'Depende de sí mismo' : state === 'help' ? 'Necesita ayuda' : 'Casi imposible';
      if (L === 0) lines.push('Ya ha jugado todo: depende de los demás.');
      else if (extra90 !== undefined && extra90 <= L) {
        lines.push(extra90 === 0 ? 'Con lo que tiene ya entra 9 de cada 10 veces: le basta con no hundirse.' : `Si gana ${extra90 >= L ? 'todos' : wl(extra90)} de sus ${games(L)} que quedan, entra casi seguro (9 de cada 10 veces).`);
        if (extra50 !== undefined && extra50 < extra90) lines.push(`Con ${extra50 === 0 ? 'lo que ya tiene' : `${wl(extra50)} ${extra50 === 1 ? 'victoria más' : 'victorias más'}`} entra una de cada dos veces.`);
      } else if (extra50 !== undefined && extra50 <= L) {
        lines.push(`Necesita ganar ${extra50 >= L ? 'todo lo que le queda' : `${wl(extra50)} de sus ${games(L)}`} y, aun así, entra solo la mitad de las veces: depende de otros resultados.`);
      } else {
        lines.push(`Tiene que ganar todo (${games(L)}) y que pierdan casi todos los de delante.`);
      }
      if (!divGone && o.division > 0.02 && o.division < 0.98) lines.push(`También puede ganar su división (${Math.round(o.division * 100)} %).`);
      if (divGone) lines.push('La división ya no la puede ganar: solo le vale un comodín.');
    }
    // Rivales directos: los de su conferencia con opciones de verdad y victorias parecidas.
    const rivals =
      state === 'own' || state === 'help'
        ? conf
            .filter((x) => {
              const p = data.odds?.get(x.id)?.playoff ?? 0;
              return p > 0.05 && p < 0.97 && Math.abs(w(x) - w(r)) <= 2;
            })
            .sort((a, b) => Math.abs(w(a) - w(r)) - Math.abs(w(b) - w(r)))
            .slice(0, 3)
        : [];
    if (rivals.length) lines.push(`Le conviene que pierdan: ${rivals.map((x) => x.team.short).join(', ')}.`);
    out.set(r.id, { state, tag, lines, rivals, goal: 'playoffs' });
  }
  return out;
}

/* ─────────────── Ligas ─────────────── */

/** Qué meta se le cuenta a cada equipo de liga: la que tiene en juego. */
export function leagueScenarios(data: LeagueStandings): Map<string, Scenario> {
  const out = new Map<string, Scenario>();
  const { rows, zones, totalGames, comp } = data;
  const n = rows.length;
  const isUcl = comp.kind === 'ucl';
  const top = zones.find((z) => z.tone === 'top');
  const second = zones.find((z) => z.tone === 'second');
  const bottom = zones.find((z) => z.tone === 'bottom');
  const left = (r: Row) => Math.max(0, totalGames - r.gp);
  const max = (r: Row) => r.pts + 3 * left(r);

  /** Seguro entre los N primeros: menos de N rivales pueden igualarle. */
  const sureTop = (r: Row, N: number) => rows.filter((x) => x.id !== r.id && max(x) >= r.pts).length < N;
  /** Imposible entre los N primeros: N rivales tienen ya más puntos de los que él puede sumar. */
  const goneTop = (r: Row, N: number) => rows.filter((x) => x.id !== r.id && x.pts > max(r)).length >= N;

  const say = (need: Need | undefined, r: Row, what: string): string | null => {
    if (!need) return null;
    const L = left(r);
    const p90 = need.p90 !== undefined ? Math.max(0, need.p90 - r.pts) : undefined;
    const p50 = need.p50 !== undefined ? Math.max(0, need.p50 - r.pts) : undefined;
    if (p90 !== undefined && p90 <= 3 * L) {
      if (p90 === 0) return `Con los puntos que ya tiene suele bastar para ${what}.`;
      const vict = Math.ceil(p90 / 3);
      return `Con ${p90} puntos más (unas ${vict} ${vict === 1 ? 'victoria' : 'victorias'} de ${games(L)}) se asegura ${what} 9 de cada 10 veces. Suele bastar con llegar a ${need.p90}.`;
    }
    if (p50 !== undefined && p50 <= 3 * L) return `Para ${what} necesita unos ${p50} puntos más de ${3 * L} posibles y que fallen los de delante.`;
    return null;
  };

  for (const r of rows) {
    const o = data.odds?.get(r.id);
    const lines: string[] = [];
    let state: ScenarioState = 'long';
    let tag = '';
    let goal = '';
    const topN = top?.to ?? 0;
    const top2N = second ? second.to : topN;
    const safeN = bottom ? n - (bottom.to - bottom.from + 1) : n;

    // Metas de más alta a más baja, con su probabilidad y sus cuentas seguras.
    type Goal = { key: string; label: string; p: number; need?: Need; sure: boolean; gone: boolean; sureTag: string };
    const goals: Goal[] = [];
    if (o) {
      if (!isUcl) goals.push({ key: 'first', label: 'el título', p: o.first, need: o.need?.first, sure: sureTop(r, 1), gone: goneTop(r, 1), sureTag: 'Campeón' });
      if (topN) goals.push({ key: 'top', label: isUcl ? 'el top 8' : `la ${top!.label}`, p: o.top, need: o.need?.top, sure: sureTop(r, topN), gone: goneTop(r, topN), sureTag: isUcl ? 'Top 8 asegurado' : `${top!.label} asegurada` });
      if (second) goals.push({ key: 'top2', label: isUcl ? 'el top 24 (playoff)' : `Europa (${second.label} o más)`, p: o.top + o.second, need: o.need?.topSecond, sure: sureTop(r, top2N), gone: goneTop(r, top2N), sureTag: isUcl ? 'Top 24 asegurado' : 'Europa asegurada' });
      if (bottom && !isUcl) {
        const below = rows.filter((x) => x.id !== r.id && max(x) < r.pts).length;
        const doomed = rows.filter((x) => x.id !== r.id && x.pts > max(r)).length >= safeN;
        goals.push({ key: 'safe', label: 'la permanencia', p: 1 - o.bottom, need: o.need?.safe, sure: below >= n - safeN, gone: doomed, sureTag: 'Salvado' });
      }
    }
    const tagFor = (p: number): [ScenarioState, string] => (p > 0.5 ? ['own', 'Favorito'] : p >= 0.1 ? ['help', 'Con opciones'] : ['long', 'Lo tiene difícil']);
    // La meta principal: la más alta con al menos un 10 % (o la ya asegurada más alta, si no hay otra en juego).
    const alive = goals.filter((g) => !g.sure && !g.gone);
    const main = alive.find((g) => g.p >= 0.1) ?? (goals.find((g) => g.sure) ? undefined : alive[alive.length - 1]);
    const sureBest = goals.find((g) => g.sure);
    if (main) {
      goal = main.label;
      [state, tag] = tagFor(main.p);
      if (main.key === 'safe') tag = main.p > 0.9 ? 'Tranquilo' : main.p > 0.5 ? 'Apretado' : 'En peligro';
      lines.push(say(main.need, r, main.label) ?? `Para ${main.label} necesita ganar casi todo y que fallen los demás.`);
      lines.push(`Opciones de ${main.label} ahora: ${Math.round(main.p * 100)} %.`);
      if (sureBest) lines.push(`${sureBest.sureTag}: eso ya no se lo quita nadie.`);
      // Si además tiene riesgo de bajar, se le avisa
      const safe = goals.find((g) => g.key === 'safe');
      if (safe && main !== safe && !safe.sure && safe.p < 0.95) {
        const s = say(safe.need, r, 'la permanencia');
        if (s) lines.push(`Ojo abajo: ${s.charAt(0).toLowerCase()}${s.slice(1)}`);
      }
    } else if (sureBest) {
      goal = sureBest.label;
      [state, tag] = ['clinched', sureBest.sureTag];
      const next = alive.find((g) => g.p >= 0.02 && goals.indexOf(g) < goals.indexOf(sureBest));
      if (next) lines.push(`Ahora va a por ${next.label} (${Math.round(next.p * 100)} %). ${say(next.need, r, next.label) ?? ''}`.trim());
    } else if (goals.length) {
      goal = goals[goals.length - 1].label;
      [state, tag] = ['eliminated', isUcl ? 'Fuera' : 'Descendido'];
    }
    if (!tag && o) {
      [state, tag] = ['own', 'Mitad de tabla'];
      lines.push('Ni Europa ni descenso a la vista.');
    }
    // Rivales directos: los que pelean por lo mismo y están a pocos puntos.
    const rivals =
      state === 'own' || state === 'help'
        ? rows
            .filter((x) => x.id !== r.id && Math.abs(x.pts - r.pts) <= 6 && Math.abs(x.rank - r.rank) <= 4)
            .sort((a, b) => Math.abs(a.pts - r.pts) - Math.abs(b.pts - r.pts))
            .slice(0, 3)
        : [];
    if (rivals.length && goal) lines.push(`Le conviene que pinchen: ${rivals.map((x) => x.team.short || x.team.name).join(', ')}.`);
    if (state === 'eliminated' && !lines.length) lines.push(`Aunque gane todo (${max(r)} puntos), ya no le alcanza.`);
    if (state === 'clinched' && !lines.length) lines.push('Pase lo que pase en lo que queda, lo tiene.');
    out.set(r.id, { state, tag, lines, rivals, goal });
  }
  return out;
}
