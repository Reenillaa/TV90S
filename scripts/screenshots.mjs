// Capturas de inicio y ficha en móvil y escritorio → docs/screenshots/
// Uso: npm run build && npx vite preview --port 4182 &  luego  npm run screens
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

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
  await page.goto(`${BASE}#/partido/demo-nfl-ne-buf`);
  await page.waitForSelector('[data-testid=match-page]');
  await settle(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `docs/screenshots/ficha-${name}.jpg`, type: 'jpeg', quality: 82 });
  // Fútbol, para ver otro juego de colores
  await page.goto(`${BASE}#/futbol`);
  await settle(page);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `docs/screenshots/futbol-${name}.jpg`, type: 'jpeg', quality: 82 });
  await ctx.close();
}
await browser.close();
console.log('Capturas en docs/screenshots/');
