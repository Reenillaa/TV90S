import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { blockEspn } from './espn';

// Estas pruebas usan la demo: sin datos en tiempo real.
test.beforeEach(async ({ context }) => {
  await blockEspn(context);
});

const PNG = readFileSync('public/icons/icon-192.png');

test.describe('identidad de equipos', () => {
  test.beforeEach(async ({ page }) => {
    // Las pruebas no dependen de Wikimedia: sus imágenes se sirven con un PNG local.
    await page.route(/upload\.wikimedia\.org|en\.wikipedia\.org/, (route) =>
      route.request().resourceType() === 'image' ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : route.abort(),
    );
  });

  test('el destacado y la ficha usan los colores y escudos de los equipos', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('.hero');
    await expect(hero).toHaveAttribute('style', /--home-1:\s*#002244/);
    await expect(hero).toHaveAttribute('style', /--away-1:\s*#00338D/);
    const logo = page.locator('.board-row[data-side="home"] .team-logo');
    await expect(logo).toHaveAttribute('data-kind', 'logo');
    await expect(logo.locator('img')).toHaveAttribute('src', /upload\.wikimedia\.org\/wikipedia\/en\/thumb\/b\/b9\/New_England_Patriots_logo\.svg/);
    await expect(page.locator('.board-panel .progress')).toHaveAttribute('aria-label', /3\.º cuarto, quedan 08:12/);

    await page.getByTestId('hero-cta').click();
    await expect(page.locator('.match-head .team-logo[data-kind="logo"]')).toHaveCount(2);
    const facts = page.getByTestId('match-facts');
    await expect(facts).toContainText('Gillette Stadium');
    await expect(facts).toContainText('Foxborough');
    await expect(facts).toContainText('3 directo, 1 embed, 1 externa');
    await expect(facts).toContainText('Español, inglés');
  });

  test('un partido programado muestra la cuenta atrás', async ({ page }) => {
    await page.goto('/#/partido/demo-nfl-kc-bal');
    await expect(page.getByTestId('match-facts')).toContainText(/Empieza en \d+ (h|min)/);
  });

  test('sin escudos se muestran iniciales con los colores del equipo', async ({ page }) => {
    await page.goto('/#/catalogo/ajustes');
    const sw = page.getByTestId('logos-switch');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await page.goto('/#/futbol');
    await expect(page.locator('.team-logo img')).toHaveCount(0);
    const mono = page.locator('.board-row[data-side="home"] .team-logo');
    await expect(mono).toHaveAttribute('data-kind', 'mono');
    await expect(mono).toContainText('RMA');
    // El dorado del Madrid es claro: el monograma usa texto carbón
    await expect(mono).toHaveAttribute('style', /--mono-ink:\s*#111111/);
  });

  test('si el escudo no carga, queda el monograma', async ({ page }) => {
    await page.unroute(/upload\.wikimedia\.org|en\.wikipedia\.org/);
    await page.route(/upload\.wikimedia\.org|en\.wikipedia\.org/, (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/#/partido/demo-fut-rma-fcb');
    await expect(page.locator('.match-head .team-logo[data-kind="mono"]')).toHaveCount(2, { timeout: 8000 });
  });

  test('importación: colores y escudo propios del equipo, rechazando URLs no https', async ({ page }) => {
    await page.route('https://example.org/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await page.goto('/#/catalogo/importar');
    const doc = {
      schema: 'tele90.catalog',
      version: 1,
      entries: [
        {
          sport: 'futbol',
          competition: 'LaLiga',
          home: { name: 'Getafe CF', short: 'GET', colors: ['#004FA3', '#FFFFFF'], logo: 'https://example.org/getafe.png' },
          away: { name: 'CA Osasuna', short: 'OSA', colors: ['#D91A21', '#0A346F'], logo: 'javascript:alert(1)' },
          start: '2026-12-20T15:00:00Z',
        },
      ],
    };
    await page.getByTestId('import-text').fill(JSON.stringify(doc));
    await page.getByRole('button', { name: 'Importar texto' }).click();
    await expect(page.getByTestId('import-report')).toContainText('1 emisión nueva');
    await page.goto('/#/futbol');
    const row = page.locator('.agenda-item', { hasText: 'Getafe CF' });
    await expect(row).toHaveAttribute('style', /--home-1:\s*#004FA3/);
    await row.locator('.agenda-open').click();
    const logos = page.locator('.match-head .team-logo');
    await expect(logos.nth(0)).toHaveAttribute('data-kind', 'logo');
    await expect(logos.nth(0).locator('img')).toHaveAttribute('src', 'https://example.org/getafe.png');
    await expect(logos.nth(1)).toHaveAttribute('data-kind', 'mono');
  });
});
