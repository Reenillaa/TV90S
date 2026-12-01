/**
 * Canal de inicio por apartado: el usuario elige un canal de sus listas para NFL, para
 * todo el fútbol o para una competición concreta (LaLiga, Premier…). Al abrir cualquier
 * partido de ese apartado, la ficha arranca con ese canal. Se guarda por perfil de TV,
 * con una copia del canal para que siga funcionando aunque se recargue la lista.
 */
import { useCallback, useEffect, useState } from 'react';
import { compsOf } from '../data/competitions';
import { dbGet, dbSet } from './db';
import type { Channel } from './iptv';
import { currentProfileId, profileKey } from './profiles';
import type { Match, Source } from './types';
import { guessFormat } from './url';

export interface SectionPick {
  channelId: string;
  name: string;
  url: string;
  logo?: string;
  insecure?: boolean;
  tvgId?: string;
  /** Lista de la que salió (solo para mostrarlo). */
  listName?: string;
  pickedAt: string;
}

export type SectionMap = Record<string, SectionPick>;

export interface Section {
  id: string;
  label: string;
  /** Color de la competición (o del deporte). */
  accent: string;
  /** Competición cuyo escudo se enseña. */
  logo?: string;
  /** Las competiciones de fútbol cuelgan de «futbol». */
  parent?: string;
}

/** Apartados en los que se puede fijar un canal: deporte entero y cada competición. */
export const SECTIONS: Section[] = [
  { id: 'nfl', label: 'NFL', accent: '#2b5fd9', logo: 'nfl' },
  { id: 'futbol', label: 'Fútbol (todo)', accent: '#2ecc71' },
  ...compsOf('futbol').map((c) => ({ id: c.id, label: c.short, parent: 'futbol', accent: c.accent, logo: c.id })),
];

export const sectionLabel = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? id;

const KEY = 'tv-secciones';
const EVENT = 'tele90:secciones';

export function pickFromChannel(c: Channel, listName?: string): SectionPick {
  return { channelId: c.id, name: c.name, url: c.url, logo: c.logo, insecure: c.insecure, tvgId: c.tvgId, listName, pickedAt: new Date().toISOString() };
}

export function channelFromPick(p: SectionPick): Channel {
  return { id: p.channelId, name: p.name, url: p.url, logo: p.logo, insecure: p.insecure, tvgId: p.tvgId, groups: [], notes: [] };
}

/** El canal elegido para un partido: primero el de su competición y, si no, el de su deporte. */
export function pickForMatch(map: SectionMap, m: Pick<Match, 'sport' | 'comp'> | undefined): { section: string; pick: SectionPick } | null {
  if (!m) return null;
  if (m.comp && map[m.comp]) return { section: m.comp, pick: map[m.comp] };
  if (map[m.sport]) return { section: m.sport, pick: map[m.sport] };
  return null;
}

/** Fuente de vídeo para el reproductor a partir del canal elegido. */
export function sourceFromPick(p: SectionPick, section: string): Source {
  const f = guessFormat(p.url);
  return { id: `sec-${p.channelId}`, kind: 'video', provider: p.name, url: p.url, format: f === 'auto' ? 'hls' : f, tryTs: true, origin: `Tu canal de ${sectionLabel(section)}` };
}

export const readSections = async (pid: string) => (await dbGet<SectionMap>(profileKey(pid, KEY))) ?? {};
export const writeSections = (pid: string, map: SectionMap) => dbSet(profileKey(pid, KEY), map);
export const sectionsKey = (pid: string) => profileKey(pid, KEY);

/** Canales por apartado del perfil indicado (o del perfil de TV activo). */
export function useSections(pid?: string) {
  const id = pid ?? currentProfileId();
  const [map, setMap] = useState<SectionMap>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      readSections(id).then((m) => {
        if (!alive) return;
        setMap(m);
        setReady(true);
      });
    load();
    // Otras partes de la app (u otra pestaña con el mismo perfil) avisan al cambiar
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) load();
    };
    addEventListener(EVENT, on);
    return () => {
      alive = false;
      removeEventListener(EVENT, on);
    };
  }, [id]);

  const set = useCallback(
    (section: string, pick: SectionPick | null) => {
      setMap((prev) => {
        const next = { ...prev };
        if (pick) next[section] = pick;
        else delete next[section];
        writeSections(id, next).then(() => dispatchEvent(new CustomEvent(EVENT, { detail: id })));
        return next;
      });
    },
    [id],
  );

  return { map, ready, set };
}
