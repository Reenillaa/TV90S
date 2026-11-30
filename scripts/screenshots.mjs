// Capturas de inicio y ficha en móvil y escritorio → docs/screenshots/
// Uso: npm run build && npx vite preview --port 4182 &  luego  npm run screens
import { chromium, devices } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

// Datos de ESPN grabados (tests/fixtures/espn) para que las capturas sean reproducibles.
const F = 'tests/fixtures/espn';
function fixture(url) {
  const u = new URL(url), p = u.pathname, q = u.searchParams;
  if (p.endsWith('/football/nfl/scoreboard')) return !q.toString() ? `${F}/nfl-scoreboard.json` : q.get('week') === '18' ? `${F}/nfl-week18.json` : null;
  if (p.endsWith('/football/nfl/standings')) return `${F}/nfl-standings.json`;
  if (p.endsWith('/football/nfl/teams')) return `${F}/nfl-teams.json`;
  if (p.endsWith('/soccer/esp.1/scoreboard') && !q.toString()) return `${F}/esp1-scoreboard.json`;
  if (p.endsWith('/soccer/esp.1/standings')) return `${F}/esp1-standings.json`;
  if (p.endsWith('/soccer/esp.1/teams')) return `${F}/esp1-teams.json`;
  if (p.endsWith('/soccer/esp.copa_del_rey/scoreboard') && !q.toString()) return `${F}/cdr-scoreboard.json`;
  return null;
}
const mock = (ctx) =>
  ctx.route('https://site.api.espn.com/**', (route) => {
    const f = fixture(route.request().url());
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: f && existsSync(f) ? readFileSync(f) : '{"events":[],"children":[]}' });
  });

const BASE = process.env.SCREENS_URL || 'http://localhost:4182/';
mkdirSync('docs/screenshots', { recursive: true });

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader'], proxy });
// Espera a que los escudos visibles terminen (cargados o sustituidos por el monograma).
const settle = (page) =>
  page.waitForFunction(() => [...document.querySelectorAll('.team-logo img')].every((i) => i.complete), null, { timeout: 8000 }).catch(() => undefined);
const targets = [
  ['escritorio', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
  ['movil', { ...devices['Pixel 7'] }],
];
for (const [name, opts] of targets) {
  const ctx = await browser.newContext(opts);
  await mock(ctx);
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.waitForSelector('[data-testid=ball-stage][data-mode="3d"]', { timeout: 15000 }).catch(() => undefined);
  await settle(page);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `docs/screenshots/inicio-${name}.jpg`, type: 'jpeg', quality: 82 });
  await page.evaluate(() => document.querySelector('#galeria-titulo')?.closest('section')?.scrollIntoView({ block: 'start' }));
  await settle(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `docs/screenshots/galeria-${name}.jpg`, type: 'jpeg', quality: 82 });
  await page.goto(BASE);
  await page.click('[data-testid=hero-cta]');
  await page.waitForSelector('[data-testid=match-page]');
  await settle(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `docs/screenshots/ficha-${name}.jpg`, type: 'jpeg', quality: 82 });
  // Fútbol, para ver otro juego de colores
  await page.goto(`${BASE}#/futbol`);
  await settle(page);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `docs/screenshots/futbol-${name}.jpg`, type: 'jpeg', quality: 82 });
  // Clasificaciones
  for (const [file, hash] of [
    ['clasificacion-nfl', '#/nfl/clasificacion'],
    ['clasificacion-laliga', '#/futbol/clasificacion/esp.1'],
    ['mapa-nfl', '#/nfl/mapa'],
    ['mapa-laliga', '#/futbol/mapa/esp.1'],
  ]) {
    await page.goto(`${BASE}${hash}`);
    await page.waitForSelector(hash.includes('mapa') ? '.map-svg' : '.st-head');
    if (hash.includes('mapa')) {
      await page.waitForTimeout(2200);
      await page.locator('.map-pin').nth(3).click();
    }
    await settle(page);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `docs/screenshots/${file}-${name}.jpg`, type: 'jpeg', quality: 82 });
  }
  await ctx.close();
}
await browser.close();
console.log('Capturas en docs/screenshots/');
