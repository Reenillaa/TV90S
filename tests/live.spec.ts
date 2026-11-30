import { expect, test } from '@playwright/test';
import { blockEspn, mockEspn } from './espn';

// Datos reales de ESPN grabados el 30-11-2026 (semana 13 de la NFL, jornada 14 de LaLiga).
test.describe('datos en tiempo real', () => {
  test.beforeEach(async ({ context }) => {
    await mockEspn(context);
  });

  test('la NFL muestra el último partido y se puede ver lo próximo y los resultados', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.data-status')).toContainText('Datos en vivo');
    await expect(page.getByTestId('hero-cta')).toBeVisible();
    // Sin favoritos, el destacado es lo último que ha terminado.
    await expect(page.locator('.board-meta')).toContainText('Final');
    await expect(page.locator('.badge.demo')).toHaveCount(0);

    await page.getByTestId('mode-proximos').click();
    await expect(page.locator('.tv[data-active="true"]')).toHaveAttribute('aria-label', /Carolina Panthers|Tampa Bay Buccaneers/);
    await page.getByTestId('mode-resultados').click();
    await expect(page.locator('.tv[data-active="true"] .vs.score')).toBeVisible();
    await expect(page.getByTestId('agenda-results').locator('.agenda-open').first()).toBeVisible();
  });

  test('clasificación NFL con cuadro de playoffs y probabilidades', async ({ page }) => {
    await page.goto('/#/nfl/clasificacion');
    await expect(page.locator('.st-head h1')).toHaveText('Clasificación NFL');
    const ladder = page.locator('.ladder .seed-card');
    await expect(ladder).toHaveCount(7);
    await expect(ladder.first()).toContainText('Bills');
    await expect(ladder.first()).toContainText('ronda libre');
    await expect(ladder.first().locator('.odds-num')).toHaveText(/>99 %|\d+ %/);
    await expect(page.locator('.division')).toHaveCount(4);
    await page.getByRole('tab', { name: 'NFC' }).click();
    await expect(page.locator('.ladder')).toContainText('49ers');
    // Nunca se muestra certeza absoluta
    await expect(page.locator('.st-wrap')).not.toContainText(/\b100 %|\b0 %/);
  });

  test('seguir a un equipo lo pone primero en la portada', async ({ page }) => {
    await page.goto('/#/nfl/clasificacion');
    await page.getByRole('tab', { name: 'NFC' }).click();
    await page.getByRole('button', { name: 'Seguir a Carolina Panthers' }).first().click();
    await page.getByRole('tab', { name: 'Partidos' }).click();
    await expect(page.locator('.fav-badge')).toHaveText('Equipo que sigues');
    await expect(page.locator('.board-panel')).toContainText('Panthers');
    await expect(page.locator('.tv[data-active="true"]')).toHaveAttribute('aria-label', /Carolina Panthers/);
  });

  test('LaLiga: tabla con zonas y probabilidades', async ({ page }) => {
    await page.goto('/#/futbol/clasificacion/esp.1');
    const table = page.getByTestId('league-table');
    await expect(table.locator('.st-row:not(.st-header)')).toHaveCount(20);
    await expect(table.locator('.st-row:not(.st-header)').first()).toContainText('Barcelona');
    await expect(table.locator('.st-row:not(.st-header)').first()).toHaveAttribute('data-zone', 'top');
    await expect(table.locator('.st-row:not(.st-header)').last()).toHaveAttribute('data-zone', 'bottom');
    await expect(page.locator('.zones-legend')).toContainText('Descenso');
  });

  test('Copa del Rey por rondas, traducidas', async ({ page }) => {
    await page.goto('/#/futbol/clasificacion/esp.copa_del_rey');
    await expect(page.locator('.cup-round h2').first()).toHaveText('Segunda ronda');
    await expect(page.locator('.cup-card')).toHaveCount(10);
  });

  test('mapa de la NFL: 32 escudos, ficha al tocar y filtro por división', async ({ page }) => {
    await page.goto('/#/nfl/mapa');
    await expect(page.getByTestId('team-map').locator('.map-pin')).toHaveCount(32);
    await page.locator('.map-pin[aria-label^="Kansas City Chiefs"]').click();
    const card = page.locator('.map-card');
    await expect(card).toContainText('Kansas City Chiefs');
    await expect(card).toContainText('Playoffs');
    await page.getByRole('button', { name: 'AFC West' }).click();
    await expect(page.locator('.map-markers > g[data-off]')).toHaveCount(28);
    // Teclado: Enter sobre un escudo abre su ficha
    await page.locator('.map-pin[aria-label^="Buffalo Bills"]').focus();
    await page.keyboard.press('Enter');
    await expect(card).toContainText('Buffalo Bills');
  });

  test('mapa de LaLiga con los 20 equipos sobre España', async ({ page }) => {
    await page.goto('/#/futbol/mapa/esp.1');
    await expect(page.getByTestId('team-map').locator('.map-pin')).toHaveCount(20);
    await expect(page.locator('.st-head h1')).toHaveText('Mapa de LaLiga');
    await expect(page.locator('.st-head')).not.toContainText('Sin ubicación');
  });

  test('LaLiga: carrera por el título, lucha por la permanencia y zonas', async ({ page }) => {
    await page.goto('/#/futbol/clasificacion/esp.1');
    const races = page.locator('.race');
    await expect(races.first()).toContainText('Carrera por el título');
    await expect(races.first().locator('li').first()).toContainText('Barcelona');
    await expect(races.nth(1)).toContainText('Lucha por la permanencia');
    await expect(races.nth(1)).toContainText('Málaga');
    await expect(page.locator('.zone-divider').first()).toContainText('Champions');
    await expect(page.locator('.st-row[data-podium="1"]')).toContainText('Barcelona');
  });

  test('un partido terminado ofrece el resumen del canal oficial y la ficha de ESPN', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('hero-cta').click();
    const list = page.getByTestId('source-list');
    await expect(list).toContainText('Resumen en YouTube (@NFL)');
    await expect(list).toContainText('youtube.com');
    await expect(list).toContainText('Jugadas y estadísticas en ESPN');
    await list.locator('.source-btn', { hasText: 'YouTube' }).click();
    const link = page.getByTestId('external-panel').getByRole('link', { name: 'Abrir proveedor' });
    await expect(link).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/@NFL\/search\?query=/);
  });
});

test('si ESPN no responde, se usa la demo y se avisa', async ({ page, context }) => {
  await blockEspn(context);
  await page.goto('/');
  await expect(page.locator('.data-status')).toContainText('Sin datos en vivo, mostrando la demo');
  await expect(page.locator('.board-name').first()).toContainText('Patriots');
});
