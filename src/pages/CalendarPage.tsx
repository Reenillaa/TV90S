import { useEffect, useMemo, useState } from 'react';
import { DemoBadge, scoreText, StatusBadge, TeamLogo } from '../components/bits';
import { IconLeft, IconRight, IconStar } from '../components/icons';
import { CompBadge, CompLogo } from '../components/SubNav';
import { compOf, compsOf } from '../data/competitions';
import { hasFav } from '../lib/agenda';
import { useMonth } from '../lib/live/month';
import { hrefFor } from '../lib/router';
import { useStore } from '../lib/store';
import { fmtTime, madridDayKey } from '../lib/time';
import type { Match, Sport } from '../lib/types';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const shiftMonth = (ym: string, d: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
};

interface Props {
  sport?: Sport;
  month?: string;
  onOpen: (m: Match) => void;
}

export function CalendarPage({ sport, month, onOpen }: Props) {
  const { matches, favTeams, data, setCalendarEntries } = useStore();
  const today = madridDayKey(new Date());
  const ym = month ?? today.slice(0, 7);
  const [comp, setComp] = useState<string | null>(null);
  const [onlyFav, setOnlyFav] = useState(false);
  const [day, setDay] = useState<string>(ym === today.slice(0, 7) ? today : `${ym}-01`);
  const live = data.mode === 'live';
  const monthData = useMonth(ym, live);

  useEffect(() => {
    if (monthData.status === 'ok') setCalendarEntries(monthData.entries);
  }, [monthData, setCalendarEntries]);
  useEffect(() => setDay(ym === today.slice(0, 7) ? today : `${ym}-01`), [ym, today]);
  useEffect(() => setComp(null), [sport]);

  const list = useMemo(
    () =>
      matches
        .filter((m) => madridDayKey(m.start).startsWith(ym))
        .filter((m) => !sport || m.sport === sport)
        .filter((m) => !comp || compOf(m)?.id === comp)
        .filter((m) => !onlyFav || hasFav(m, favTeams))
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
    [matches, ym, sport, comp, onlyFav, favTeams],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of list) {
      const k = madridDayKey(m.start);
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return map;
  }, [list]);

  const [y, mo] = ym.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  const dayList = byDay.get(day) ?? [];
  const comps = sport === 'nfl' ? [] : compsOf('futbol');
  const dayLabel = new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayTitle = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);

  return (
    <main id="contenido" className="calendar-page page-enter" data-testid="calendar-page" data-sport={sport}>
      <div className="st-wrap">
        <header className="cal-head">
          <div>
            <h1>Calendario</h1>
            <p>
              {live
                ? monthData.status === 'loading'
                  ? 'Cargando los partidos del mes…'
                  : `${list.length} partidos en ${MONTHS[mo - 1]}. Toca un día para ver sus partidos.`
                : 'Modo demo: solo los partidos de la demo y los que has añadido.'}
            </p>
          </div>
          <div className="cal-month">
            <a className="round-btn" href={hrefFor({ name: 'calendar', sport, month: shiftMonth(ym, -1) })} aria-label="Mes anterior">
              <IconLeft />
            </a>
            <strong className="cal-month-name">
              {MONTHS[mo - 1]} <span className="num">{y}</span>
            </strong>
            <a className="round-btn" href={hrefFor({ name: 'calendar', sport, month: shiftMonth(ym, 1) })} aria-label="Mes siguiente" data-testid="cal-next">
              <IconRight />
            </a>
            {ym !== today.slice(0, 7) && (
              <a className="small-btn" href={hrefFor({ name: 'calendar', sport })}>
                Hoy
              </a>
            )}
          </div>
        </header>

        <div className="cal-filters">
          {(
            [
              [undefined, 'Todo'],
              ['nfl', 'NFL'],
              ['futbol', 'Fútbol'],
            ] as const
          ).map(([s, label]) => (
            <a key={label} className="chip" aria-pressed={sport === s} href={hrefFor({ name: 'calendar', sport: s, month })} data-s={s ?? 'todo'}>
              {label}
            </a>
          ))}
          <button type="button" className="chip" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)} data-testid="cal-fav">
            <IconStar filled={onlyFav} /> Mis equipos
          </button>
        </div>
        {comps.length > 0 && (
          <div className="comp-strip cal-comps">
            {comps.map((c) => (
              <button key={c.id} type="button" className="comp-chip" aria-current={comp === c.id ? 'page' : undefined} style={{ ['--accent' as string]: c.accent }} onClick={() => setComp(comp === c.id ? null : c.id)} data-comp={c.id}>
                <CompLogo id={c.id} size={22} />
                {c.short}
              </button>
            ))}
          </div>
        )}

        <div className="cal-grid" role="grid" aria-label={`${MONTHS[mo - 1]} de ${y}`} data-loading={monthData.status === 'loading' || undefined}>
          {WEEK.map((w) => (
            <span key={w} className="cal-wd" role="columnheader">
              {w}
            </span>
          ))}
          {cells.map((k, i) => {
            if (!k) return <span key={`x${i}`} className="cal-cell empty" aria-hidden="true" />;
            const ms = byDay.get(k) ?? [];
            const fav = ms.some((m) => hasFav(m, favTeams));
            const liveNow = ms.some((m) => m.status === 'live');
            return (
              <button
                key={k}
                type="button"
                role="gridcell"
                className="cal-cell"
                data-today={k === today || undefined}
                data-sel={k === day || undefined}
                data-has={ms.length > 0 || undefined}
                data-fav={fav || undefined}
                data-live={liveNow || undefined}
                data-past={k < today || undefined}
                onClick={() => setDay(k)}
                aria-label={`${Number(k.slice(8))}: ${ms.length} partidos`}
                style={{ ['--i' as string]: i }}
                data-day={k}
              >
                <span className="cal-num num">{Number(k.slice(8))}</span>
                {fav && <IconStar filled className="cal-star" />}
                <span className="cal-pills">
                  {ms.slice(0, 3).map((m) => {
                    const c = compOf(m);
                    return (
                      <span key={m.id} className="cal-pill" style={{ ['--accent' as string]: c?.accent ?? '#ffb000' }} data-fav={hasFav(m, favTeams) || undefined}>
                        <span className="cal-pill-time num">{fmtTime(m.start)}</span>
                        <span className="cal-pill-teams">
                          {m.home.short}–{m.away.short}
                        </span>
                      </span>
                    );
                  })}
                  {ms.length > 3 && <span className="cal-more num">+{ms.length - 3}</span>}
                </span>
                <span className="cal-dots" aria-hidden="true">
                  {ms.slice(0, 6).map((m) => (
                    <i key={m.id} style={{ ['--accent' as string]: compOf(m)?.accent ?? '#ffb000' }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <section className="cal-day" aria-live="polite" data-testid="cal-day">
          <h2>
            {dayTitle}
            <span className="num">{dayList.length}</span>
          </h2>
          {dayList.length === 0 ? (
            <p className="agenda-empty">Ese día no hay partidos{onlyFav ? ' de tus equipos' : ''}.</p>
          ) : (
            <ul className="cal-list">
              {dayList.map((m, i) => {
                const score = scoreText(m);
                return (
                  <li key={m.id} style={{ ['--accent' as string]: compOf(m)?.accent ?? '#ffb000', ['--i' as string]: i }} data-comp-kind={compOf(m)?.kind} data-fav={hasFav(m, favTeams) || undefined}>
                    <button type="button" className="cal-match" onClick={() => onOpen(m)}>
                      <span className="cal-time num">{fmtTime(m.start)}</span>
                      <span className="cal-teams">
                        <span>
                          <TeamLogo team={m.home} sport={m.sport} size={26} /> {m.home.name}
                        </span>
                        <span>
                          <TeamLogo team={m.away} sport={m.sport} size={26} /> {m.away.name}
                        </span>
                      </span>
                      <span className="cal-side">
                        <CompBadge match={m} size={16} />
                        {score && <span className="score num">{score}</span>}
                        {m.status !== 'scheduled' && <StatusBadge match={m} />}
                        <DemoBadge show={m.demo} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
