/**
 * Mapa de equipos con estética de marcador: siluetas de Natural Earth (world-atlas /
 * us-atlas) convertidas en una rejilla de puntos LED y escudos sobre su ciudad.
 * Se carga bajo demanda (React.lazy): d3-geo y las geometrías no van en el paquete principal.
 */
import { geoAlbersUsa, geoConicConformal, geoContains, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPoint } from 'geojson';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { LonLat } from '../../data/geo';
import { teamLook } from '../../lib/teamLook';
import type { Sport, Team } from '../../lib/types';

export interface MapTeam {
  id: string;
  team: Team;
  at: LonLat;
  city: string;
  group?: string;
  line?: string;
  odds?: { label: string; p: number }[];
}

interface Props {
  sport: Sport;
  scope: 'usa' | 'europe';
  /** Países (código ISO numérico) a resaltar; en Europa, si no se indica, los que tienen equipos. */
  highlight?: string[];
  /** Encuadre [oeste, sur, este, norte]; si no se indica, se ajusta a los equipos. */
  bbox?: [number, number, number, number];
  teams: MapTeam[];
  groups?: string[];
  onOpenTeam?: (t: MapTeam) => void;
  renderDetail: (t: MapTeam) => React.ReactNode;
}

const W = 1000;
const PAD = 34;

interface Geo {
  land: Feature<Geometry>;
  countries: FeatureCollection<Geometry, { name?: string }>;
  borders: ReturnType<typeof mesh>;
}

const cache: Partial<Record<'usa' | 'europe', Geo>> = {};

async function loadGeo(scope: 'usa' | 'europe'): Promise<Geo> {
  if (cache[scope]) return cache[scope]!;
  if (scope === 'usa') {
    const topo = (await import('us-atlas/states-10m.json')).default as unknown as Topology<{ states: GeometryCollection; nation: GeometryCollection }>;
    const nation = feature(topo, topo.objects.nation) as FeatureCollection<Geometry>;
    const geo: Geo = {
      land: nation.features[0] as Feature<Geometry>,
      countries: feature(topo, topo.objects.states) as unknown as FeatureCollection<Geometry, { name?: string }>,
      borders: mesh(topo, topo.objects.states, (a, b) => a !== b),
    };
    cache.usa = geo;
    return geo;
  }
  const topo = (await import('world-atlas/countries-110m.json')).default as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
  const geo: Geo = {
    land: (feature(topo, topo.objects.land) as FeatureCollection<Geometry>).features?.[0] ?? (feature(topo, topo.objects.land) as unknown as Feature<Geometry>),
    countries: feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry, { name?: string }>,
    borders: mesh(topo, topo.objects.countries, (a, b) => a !== b),
  };
  cache.europe = geo;
  return geo;
}

/** Separa escudos que caen en la misma ciudad y los une a su punto con una línea. */
function relax(points: { x: number; y: number }[], r: number) {
  const pos = points.map((p) => ({ x: p.x, y: p.y }));
  const min = r * 2 + 4;
  for (let it = 0; it < 160; it++) {
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        let dx = pos[j].x - pos[i].x;
        let dy = pos[j].y - pos[i].y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) {
          // Mismo punto exacto: separación determinista en círculo.
          const a = (j * 2.399) % (2 * Math.PI);
          dx = Math.cos(a);
          dy = Math.sin(a);
          d = 1;
        }
        if (d < min) {
          const push = (min - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          pos[i].x -= ux * push;
          pos[i].y -= uy * push;
          pos[j].x += ux * push;
          pos[j].y += uy * push;
        }
      }
    }
    for (let i = 0; i < pos.length; i++) {
      pos[i].x += (points[i].x - pos[i].x) * 0.03;
      pos[i].y += (points[i].y - pos[i].y) * 0.03;
    }
  }
  return pos;
}

export default function TeamMap({ sport, scope, highlight, bbox, teams, groups, renderDetail }: Props) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let alive = true;
    loadGeo(scope)
      .then((g) => alive && setGeo(g))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [scope]);

  const layout = useMemo(() => {
    if (!geo) return null;
    let projection: GeoProjection;
    let H: number;
    if (scope === 'usa') {
      projection = geoAlbersUsa();
      projection.fitWidth(W - PAD * 2, geo.land);
      const b = geoPath(projection).bounds(geo.land);
      H = Math.round(b[1][1] - b[0][1] + PAD * 2);
      projection.fitExtent(
        [
          [PAD, PAD],
          [W - PAD, H - PAD],
        ],
        geo.land,
      );
    } else {
      const pts = teams.map((t) => t.at);
      const [w, s, e, n] = bbox ?? [Math.min(...pts.map((p) => p[0])) - 1.5, Math.min(...pts.map((p) => p[1])) - 1.2, Math.max(...pts.map((p) => p[0])) + 1.5, Math.max(...pts.map((p) => p[1])) + 1.2];
      const frame: MultiPoint = { type: 'MultiPoint', coordinates: [[w, s], [e, s], [e, n], [w, n], [(w + e) / 2, n], [(w + e) / 2, s]] };
      const lat = (s + n) / 2;
      projection = geoConicConformal()
        .rotate([-(w + e) / 2, 0])
        .parallels([Math.max(-80, lat - 8), Math.min(80, lat + 8)]);
      projection.fitWidth(W - PAD * 2, frame);
      const b = geoPath(projection).bounds(frame);
      H = Math.round(Math.min(W * 1.15, Math.max(W * 0.5, b[1][1] - b[0][1] + PAD * 2)));
      projection.fitExtent(
        [
          [PAD, PAD],
          [W - PAD, H - PAD],
        ],
        frame,
      );
    }
    const path = geoPath(projection);

    // Rejilla LED: se pinta la tierra en un lienzo oculto y se muestrea.
    const step = scope === 'usa' ? 9 : 8;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let dim = '';
    let lit = '';
    if (ctx) {
      const cpath = geoPath(projection, ctx);
      ctx.fillStyle = '#0000ff';
      ctx.beginPath();
      cpath(geo.land);
      ctx.fill();
      // Sin lista explícita, se iluminan los países donde hay algún equipo.
      const hl = new Set(highlight ?? geo.countries.features.filter((f) => teams.some((t) => geoContains(f, t.at))).map((f) => String(f.id)));
      ctx.fillStyle = '#ff0000';
      for (const f of geo.countries.features) {
        if (scope === 'usa' || hl.has(String(f.id))) {
          ctx.beginPath();
          cpath(f);
          ctx.fill();
        }
      }
      const data = ctx.getImageData(0, 0, W, H).data;
      const r = scope === 'usa' ? 2.1 : 1.9;
      const dot = (x: number, y: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
      for (let y = step / 2; y < H; y += step) {
        for (let x = step / 2; x < W; x += step) {
          const i = (Math.floor(y) * W + Math.floor(x)) * 4;
          if (data[i + 3] < 128) continue;
          if (data[i] > 128) lit += dot(x, y);
          else dim += dot(x, y);
        }
      }
    }
    const markerR = scope === 'usa' ? 19 : teams.length > 30 ? 13 : 16;
    const anchors = teams.map((t) => {
      const p = projection(t.at) ?? [W / 2, H / 2];
      return { x: p[0], y: p[1] };
    });
    const placed = relax(anchors, markerR);
    return { H, borders: path(geo.borders) ?? '', dim, lit, anchors, placed, markerR };
  }, [geo, scope, highlight, bbox, teams]);

  if (failed) return <p className="agenda-empty">No se pudo cargar el mapa.</p>;

  const sel = teams.find((t) => t.id === selected) ?? null;
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelected(id);
    }
  };

  return (
    <div className="map-wrap" data-testid="team-map">
      {groups && groups.length > 1 && (
        <div className="map-filters" role="group" aria-label="Filtrar equipos">
          <button type="button" className="chip" aria-pressed={group === null} onClick={() => setGroup(null)}>
            Todos
          </button>
          {groups.map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>
              {g}
            </button>
          ))}
        </div>
      )}
      <div className="map-grid">
        <div className="map-stage">
          {!layout ? (
            <div className="map-loading" aria-hidden="true" />
          ) : (
            <svg ref={svgRef} viewBox={`0 0 ${W} ${layout.H}`} className="map-svg" role="img" aria-label={`Mapa con ${teams.length} equipos`}>
              <defs>
                <radialGradient id="map-vignette" cx="50%" cy="50%" r="70%">
                  <stop offset="60%" stopColor="#111111" stopOpacity="0" />
                  <stop offset="100%" stopColor="#111111" stopOpacity="0.9" />
                </radialGradient>
                {teams.map((t) => (
                  <clipPath id={`clip-${t.id}`} key={t.id}>
                    <circle r={layout.markerR - 3} />
                  </clipPath>
                ))}
              </defs>
              <g className="map-dots">
                <path d={layout.dim} className="dots-dim" />
                <path d={layout.lit} className="dots-lit" />
              </g>
              <path d={layout.borders} className="map-borders" />
              <rect width={W} height={layout.H} fill="url(#map-vignette)" pointerEvents="none" />
              <g className="map-leaders">
                {teams.map((t, i) => {
                  const a = layout.anchors[i];
                  const p = layout.placed[i];
                  const moved = Math.hypot(a.x - p.x, a.y - p.y) > 3;
                  return (
                    <g key={t.id} data-off={group && t.group !== group ? true : undefined}>
                      <circle cx={a.x} cy={a.y} r={2.6} className="map-anchor" />
                      {moved && <line x1={a.x} y1={a.y} x2={p.x} y2={p.y} className="map-leader" />}
                    </g>
                  );
                })}
              </g>
              <g className="map-markers">
                {teams.map((t, i) => {
                  const p = layout.placed[i];
                  const look = teamLook(sport, t.team);
                  const off = group !== null && t.group !== group;
                  const on = selected === t.id;
                  return (
                    <g key={t.id} transform={`translate(${p.x} ${p.y})`} data-off={off || undefined}>
                      <g
                        className="map-pin"
                        data-selected={on || undefined}
                        style={{ ['--i' as string]: Math.min(i, 40), ['--c1' as string]: look.c1, ['--c2' as string]: look.glow }}
                        tabIndex={off ? -1 : 0}
                        role="button"
                        aria-label={`${t.team.name}, ${t.city}`}
                        aria-pressed={on}
                        onClick={() => setSelected(t.id)}
                        onKeyDown={(e) => onKey(e, t.id)}
                      >
                        <circle r={layout.markerR + 5} className="pin-pulse" />
                        <circle r={layout.markerR} className="pin-ring" />
                        <circle r={layout.markerR - 3} className="pin-plate" />
                        {t.team.logo ? (
                          <image href={t.team.logo} x={-(layout.markerR - 5)} y={-(layout.markerR - 5)} width={(layout.markerR - 5) * 2} height={(layout.markerR - 5) * 2} clipPath={`url(#clip-${t.id})`} preserveAspectRatio="xMidYMid meet" />
                        ) : (
                          <text className="pin-text" textAnchor="middle" dy="0.35em" fontSize={layout.markerR * 0.62}>
                            {t.team.short}
                          </text>
                        )}
                        <text className="pin-label" textAnchor="middle" y={layout.markerR + 15}>
                          {t.team.short}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>
        <aside className="map-detail" aria-live="polite">
          {sel ? (
            <div className="map-card" key={sel.id}>
              {renderDetail(sel)}
            </div>
          ) : (
            <p className="map-hint">Toca un escudo para ver su ficha. Los equipos de la misma ciudad se separan y una línea los une a su estadio.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
