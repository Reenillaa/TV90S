import { expandEntry, type RawEntry } from '../lib/catalog';
import type { Entry } from '../lib/types';

/**
 * Catálogo de demostración. Horas relativas al momento de abrir la app para que
 * siempre haya algo «En directo», «Hoy» y «Próximos». Resultados simulados.
 * Solo usa recursos de prueba públicos o generados para este proyecto.
 */
const CLIP_WEBM = 'demo/senal-de-prueba.webm';
const CLIP_MP4 = 'demo/senal-de-prueba.mp4';
const CLIP_HLS = 'demo/hls/senal.m3u8';
const BROKEN = 'demo/senal-perdida.mp4';
// Big Buck Bunny (Blender Foundation, CC BY 3.0) en el canal oficial de Blender.
const EMBED = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';

export function demoEntries(now = new Date()): Entry[] {
  const base = Math.floor(now.getTime() / 300000) * 300000;
  const at = (min: number) => new Date(base + min * 60000).toISOString();
  const day = 24 * 60;

  const raw: RawEntry[] = [
    // NFL: Patriots–Bills llega como cinco emisiones con nombres distintos.
    {
      sport: 'nfl', competition: 'NFL Semana 13', home: 'New England Patriots', away: 'Buffalo Bills', start: at(-75),
      status: 'live', score: { home: 17, away: 14 }, clock: '3.er cuarto 08:12', venue: 'Gillette Stadium', originId: 'demo:nfl-ne-buf',
      source: { kind: 'video', provider: 'Tele90 Señal de prueba', url: CLIP_WEBM, lang: 'es', format: 'webm' },
    },
    {
      sport: 'nfl', competition: 'NFL', home: 'NE Patriots', away: 'Buffalo', start: at(-75),
      source: { kind: 'video', provider: 'Canal Caído (fallo simulado)', url: BROKEN, lang: 'es', format: 'mp4' },
    },
    {
      sport: 'nfl', competition: 'NFL', home: 'Patriots', away: 'Bills', start: at(-70),
      source: { kind: 'video', provider: 'Tele90 HLS de prueba', url: CLIP_HLS, lang: 'en', format: 'hls' },
    },
    {
      sport: 'nfl', competition: 'NFL', home: 'New England', away: 'BUF Bills', start: at(-75),
      source: { kind: 'embed', provider: 'YouTube (Blender, CC BY)', url: EMBED, lang: 'en' },
    },
    {
      sport: 'nfl', competition: 'NFL', home: 'NE', away: 'Buffalo Bills', start: at(-80),
      source: { kind: 'external', provider: 'DAZN NFL Game Pass', url: 'https://www.dazn.com/es-ES/home', lang: 'en' },
    },
    {
      sport: 'nfl', competition: 'NFL Semana 13', home: 'Kansas City Chiefs', away: 'Baltimore Ravens', start: at(150), originId: 'demo:nfl-kc-bal', venue: 'Arrowhead Stadium',
      sources: [
        { kind: 'video', provider: 'Tele90 Señal de prueba MP4', url: CLIP_MP4, lang: 'es', format: 'mp4' },
        { kind: 'external', provider: 'NFL+', url: 'https://www.nfl.com/plus/', lang: 'en' },
      ],
    },
    {
      sport: 'nfl', competition: 'NFL Semana 13', home: 'Green Bay Packers', away: 'Chicago Bears', start: at(-300), status: 'final', score: { home: 24, away: 20 }, originId: 'demo:nfl-gb-chi', venue: 'Lambeau Field',
      sources: [{ kind: 'external', provider: 'NFL+', url: 'https://www.nfl.com/plus/', lang: 'en' }],
    },
    {
      sport: 'nfl', competition: 'NFL Semana 14', home: 'Philadelphia Eagles', away: 'Dallas Cowboys', start: at(day + 60), originId: 'demo:nfl-phi-dal', venue: 'Lincoln Financial Field',
      sources: [{ kind: 'video', provider: 'Tele90 Señal de prueba', url: CLIP_WEBM, lang: 'es', format: 'webm' }],
    },
    {
      sport: 'nfl', competition: 'NFL Semana 14', home: 'San Francisco 49ers', away: 'Seattle Seahawks', start: at(2 * day + 120), originId: 'demo:nfl-sf-sea',
      sources: [{ kind: 'external', provider: 'DAZN NFL Game Pass', url: 'https://www.dazn.com/es-ES/home', lang: 'en' }],
    },
    {
      sport: 'nfl', competition: 'NFL Semana 14', home: 'Detroit Lions', away: 'Minnesota Vikings', start: at(3 * day), originId: 'demo:nfl-det-min',
    },
    // Fútbol
    {
      sport: 'futbol', competition: 'LaLiga', home: 'Real Madrid', away: 'FC Barcelona', start: at(-52), status: 'live', score: { home: 1, away: 1 }, clock: 'Min 52', originId: 'demo:fut-rma-fcb', venue: 'Santiago Bernabéu',
      sources: [
        { kind: 'video', provider: 'Tele90 Señal de prueba', url: CLIP_WEBM, lang: 'es', format: 'webm' },
        { kind: 'video', provider: 'Tele90 HLS de prueba', url: CLIP_HLS, lang: 'es', format: 'hls' },
        { kind: 'external', provider: 'Movistar Plus+', url: 'https://www.movistarplus.es/', lang: 'es' },
      ],
    },
    {
      sport: 'futbol', competition: 'LaLiga', home: 'Atlético de Madrid', away: 'Sevilla FC', start: at(120), originId: 'demo:fut-atm-sev', venue: 'Metropolitano',
      sources: [
        { kind: 'video', provider: 'Tele90 Señal de prueba MP4', url: CLIP_MP4, lang: 'es', format: 'mp4' },
        { kind: 'external', provider: 'DAZN', url: 'https://www.dazn.com/es-ES/home', lang: 'es' },
      ],
    },
    {
      sport: 'futbol', competition: 'Premier League', home: 'Arsenal', away: 'Liverpool', start: at(240), originId: 'demo:fut-ars-liv',
      sources: [{ kind: 'embed', provider: 'YouTube (Blender, CC BY)', url: EMBED, lang: 'en' }],
    },
    {
      sport: 'futbol', competition: 'LaLiga', home: 'Real Betis', away: 'Valencia CF', start: at(day + 180), originId: 'demo:fut-bet-val',
      sources: [{ kind: 'external', provider: 'Movistar Plus+', url: 'https://www.movistarplus.es/', lang: 'es' }],
    },
    {
      sport: 'futbol', competition: 'Champions League', home: 'Bayern Múnich', away: 'Inter de Milán', start: at(2 * day + 240), originId: 'demo:fut-bay-int',
      sources: [{ kind: 'external', provider: 'Movistar Plus+', url: 'https://www.movistarplus.es/', lang: 'es' }],
    },
  ];

  return raw.flatMap((r) => expandEntry({ ...r, demo: true }, 'Demo', now, true).entries);
}
