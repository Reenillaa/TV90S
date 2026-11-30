import type { BrowserContext } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

/** Sin red hacia ESPN: la app debe caer en la demo. */
export async function blockEspn(context: BrowserContext) {
  await context.route('https://site.api.espn.com/**', (r) => r.abort());
  await context.route('https://a.espncdn.com/**', (r) => r.abort());
}

const F = 'tests/fixtures/espn';

/** Respuestas reales de ESPN grabadas (30-11-2026) servidas en local. */
export function espnFixture(url: string): string | null {
  const u = new URL(url);
  const p = u.pathname;
  const q = u.searchParams;
  if (p.endsWith('/football/nfl/scoreboard')) {
    if (!q.toString()) return `${F}/nfl-scoreboard.json`;
    if (q.get('seasontype') === '2' && q.get('week') === '18') return `${F}/nfl-week18.json`;
    return null;
  }
  if (p.endsWith('/football/nfl/standings')) return `${F}/nfl-standings.json`;
  if (p.endsWith('/football/nfl/teams')) return `${F}/nfl-teams.json`;
  if (p.endsWith('/soccer/esp.1/scoreboard') && !q.toString()) return `${F}/esp1-scoreboard.json`;
  if (p.endsWith('/soccer/esp.1/standings')) return `${F}/esp1-standings.json`;
  if (p.endsWith('/soccer/esp.1/teams')) return `${F}/esp1-teams.json`;
  if (p.endsWith('/soccer/esp.copa_del_rey/scoreboard') && !q.toString()) return `${F}/cdr-scoreboard.json`;
  return null;
}

export async function mockEspn(context: BrowserContext) {
  await context.route('https://site.api.espn.com/**', (route) => {
    const f = espnFixture(route.request().url());
    const body = f && existsSync(f) ? readFileSync(f) : JSON.stringify({ events: [], children: [] });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
  });
  // Escudos: PNG local para no depender del CDN.
  const png = readFileSync('public/icons/icon-192.png');
  await context.route('https://a.espncdn.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
}
