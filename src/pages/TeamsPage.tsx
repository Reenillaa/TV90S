import { useEffect, useMemo, useState } from 'react';
import { nick, TeamLogo } from '../components/bits';
import { IconCalendar, IconStar } from '../components/icons';
import { CompLogo } from '../components/SubNav';
import { compById, COMPETITIONS } from '../data/competitions';
import { favKey, hasFav } from '../lib/agenda';
import { dbGet, dbSet } from '../lib/db';
import { API, espnTeam, getJson } from '../lib/live/espn';
import { hrefFor } from '../lib/router';
import { useStore } from '../lib/store';
import { teamLook } from '../lib/teamLook';
import { fmtDay, fmtTime } from '../lib/time';
import type { Match, Sport, Team } from '../lib/types';

const TTL = 7 * 24 * 3600_000;
const memory = new Map<string, Team[]>();
const INFO = 'favTeamInfo';

/** Equipos de una competición (ESPN), guardados una semana. */
function useTeams(compId: string, live: boolean, fallback: Team[]) {
  const [teams, setTeams] = useState<Team[] | null>(memory.get(compId) ?? null);
  useEffect(() => {
    let alive = true;
    const comp = compById(compId);
    if (!comp) return;
    if (memory.has(compId)) {
      setTeams(memory.get(compId)!);
      return;
    }
    setTeams(null);
    (async () => {
      const cached = await dbGet<{ at: number; teams: Team[] }>(`teams:${compId}`);
      if (cached && Date.now() - cached.at < TTL) {
        memory.set(compId, cached.teams);
        if (alive) setTeams(cached.teams);
        return;
      }
      if (!live) {
        if (alive) setTeams(cached?.teams ?? []);
        return;
      }
      try {
        const d = await getJson<{ sports?: { leagues?: { teams?: { team: Record<string, unknown> }[] }[] }[] }>(`${API}/site/v2/sports/${comp.path}/teams`);
        const list = (d.sports?.[0]?.leagues?.[0]?.teams ?? []).map(({ team }) => espnTeam(team as never)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
        memory.set(compId, list);
        dbSet(`teams:${compId}`, { at: Date.now(), teams: list });
        if (alive) setTeams(list);
      } catch {
        if (alive) setTeams(cached?.teams ?? []);
      }
    })();
    return () => {
      alive = false;
    };
  }, [compId, live]);
  // Sin datos (demo o sin conexión): los equipos de los partidos que hay
  return teams && teams.length ? teams : teams ? fallback : null;
}

export function TeamsPage({ sport, onOpen }: { sport?: Sport; onOpen: (m: Match) => void }) {
  const { favTeams, toggleFavTeam, matches, data } = useStore();
  const leagues = COMPETITIONS.filter((c) => c.kind !== 'cup' && (!sport || c.sport === sport));
  const [compId, setCompId] = useState(leagues[0]?.id ?? 'nfl');
  const [q, setQ] = useState('');
  const [info, setInfo] = useState<Record<string, Team>>({});
  useEffect(() => {
    dbGet<Record<string, Team>>(INFO).then((v) => v && setInfo(v));
  }, []);
  useEffect(() => {
    if (!leagues.some((c) => c.id === compId)) setCompId(leagues[0]?.id ?? 'nfl');
  }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps
  const comp = compById(compId)!;
  const fallback = useMemo(() => {
    const seen = new Map<string, Team>();
    for (const m of matches) if (m.sport === comp.sport && (m.comp === compId || !m.comp)) for (const t of [m.home, m.away]) seen.set(favKey(m.sport, t), t);
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [matches, comp.sport, compId]);
  const teams = useTeams(compId, data.mode === 'live', fallback);

  // Ficha de cada equipo seguido: de lo guardado o de los partidos
  const known = useMemo(() => {
    const map = new Map<string, { sport: Sport; team: Team }>();
    for (const [k, t] of Object.entries(info)) map.set(k, { sport: k.split('|')[0] as Sport, team: t });
    for (const m of matches) for (const t of [m.home, m.away]) if (!map.has(favKey(m.sport, t))) map.set(favKey(m.sport, t), { sport: m.sport, team: t });
    return map;
  }, [info, matches]);

  const toggle = (s: Sport, t: Team) => {
    const k = favKey(s, t);
    toggleFavTeam(k);
    const next = { ...info, [k]: t };
    setInfo(next);
    dbSet(INFO, next);
  };
  const next = (k: string): Match | undefined =>
    matches
      .filter((m) => m.status !== 'final' && (favKey(m.sport, m.home) === k || favKey(m.sport, m.away) === k))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

  const shown = (teams ?? []).filter((t) => !q.trim() || `${t.name} ${t.short}`.toLowerCase().includes(q.trim().toLowerCase()));
  const myMatches = matches.filter((m) => hasFav(m, favTeams) && m.status !== 'final').sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  return (
    <main id="contenido" className="teams-page page-enter" data-testid="teams-page" data-sport={sport}>
      <div className="st-wrap">
        <header className="cal-head">
          <div>
            <h1>Mis equipos</h1>
            <p>Los que sigues salen primero en la portada, se marcan en el calendario y tienen su filtro en la clasificación.</p>
          </div>
          <a className="small-btn" href={hrefFor({ name: 'calendar', sport })}>
            <IconCalendar width={16} height={16} /> Ver en el calendario
          </a>
        </header>

        <section className="fav-strip" aria-label="Equipos que sigues" data-testid="fav-strip">
          {favTeams.length === 0 ? (
            <p className="agenda-empty">Aún no sigues a nadie. Toca la estrella de un equipo para empezar.</p>
          ) : (
            favTeams.map((k, i) => {
              const it = known.get(k);
              const name = it?.team.name ?? k.split('|')[1];
              const look = it ? teamLook(it.sport, it.team) : null;
              const nm = next(k);
              return (
                <div key={k} className="fav-card" style={{ ['--c1' as string]: look?.c1 ?? '#ffb000', ['--c2' as string]: look?.glow ?? '#ffb000', ['--i' as string]: i }}>
                  {it && <TeamLogo team={it.team} sport={it.sport} size={52} />}
                  <strong>{it ? nick(name, it.sport) : name}</strong>
                  {nm ? (
                    <button type="button" className="linkish fav-next" onClick={() => onOpen(nm)}>
                      {nm.status === 'live' ? 'En directo ahora' : `${fmtDay(nm.start)}, ${fmtTime(nm.start)}`}
                    </button>
                  ) : (
                    <span className="fav-next muted">Sin partido próximo</span>
                  )}
                  <button type="button" className="follow" aria-pressed onClick={() => (it ? toggle(it.sport, it.team) : toggleFavTeam(k))} aria-label={`Dejar de seguir a ${name}`}>
                    <IconStar filled />
                  </button>
                </div>
              );
            })
          )}
        </section>

        {myMatches.length > 0 && (
          <p className="note">
            Próximo de tus equipos:{' '}
            <button type="button" className="linkish" onClick={() => onOpen(myMatches[0])}>
              {myMatches[0].home.name} – {myMatches[0].away.name}, {fmtDay(myMatches[0].start)} {fmtTime(myMatches[0].start)}
            </button>
          </p>
        )}

        <div className="comp-strip">
          {leagues.map((c) => (
            <button key={c.id} type="button" className="comp-chip" aria-current={compId === c.id ? 'page' : undefined} style={{ ['--accent' as string]: c.accent }} onClick={() => setCompId(c.id)} data-comp={c.id}>
              <CompLogo id={c.id} size={22} />
              {c.short}
            </button>
          ))}
        </div>
        <input className="tv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar en ${comp.name}`} aria-label="Buscar equipo" data-testid="teams-search" />
        {teams === null ? (
          <div className="team-grid">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className="team-tile skeleton" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="agenda-empty">No hay equipos que mostrar{data.mode === 'demo' ? ' en modo demo para esta competición' : ''}.</p>
        ) : (
          <ul className="team-grid" style={{ ['--accent' as string]: comp.accent }}>
            {shown.map((t, i) => {
              const k = favKey(comp.sport, t);
              const on = favTeams.includes(k);
              const look = teamLook(comp.sport, t);
              return (
                <li key={k}>
                  <button
                    type="button"
                    className="team-tile"
                    aria-pressed={on}
                    onClick={() => toggle(comp.sport, t)}
                    style={{ ['--c1' as string]: look.c1, ['--c2' as string]: look.glow, ['--i' as string]: Math.min(i, 24) }}
                    aria-label={on ? `Dejar de seguir a ${t.name}` : `Seguir a ${t.name}`}
                  >
                    <TeamLogo team={t} sport={comp.sport} size={56} />
                    <span className="team-tile-name">{comp.sport === 'nfl' ? nick(t.name, 'nfl') : t.name}</span>
                    <span className="team-tile-star" aria-hidden="true">
                      <IconStar filled={on} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
