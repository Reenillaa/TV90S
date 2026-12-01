import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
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

  test('qué necesita cada uno: escenarios de playoffs (NFL) y de liga', async ({ page }) => {
    await page.goto('/#/nfl/clasificacion');
    const scn = page.getByTestId('scenarios');
    await expect(scn).toContainText('¿Qué necesita cada uno? (AFC)');
    await scn.getByRole('button', { name: 'Todos' }).click();
    await expect(scn.locator('.scn-card')).toHaveCount(16);
    await expect(scn.locator('.scn-card', { hasText: 'Bills' }).locator('.scn-tag')).toHaveText(/Campeón de división|Clasificado|Depende de sí mismo/);
    await expect(scn.locator('.scn-card[data-state="eliminated"]').first()).toContainText('ya hay 7 equipos');

    await page.goto('/#/futbol/clasificacion/esp.1');
    await scn.getByRole('button', { name: 'Todos' }).click();
    await expect(scn.locator('.scn-card')).toHaveCount(20);
    const barca = scn.locator('.scn-card', { hasText: 'Barcelona' });
    await expect(barca.locator('.scn-tag')).toHaveText('Favorito');
    await expect(barca).toContainText('el título');
    await expect(scn.locator('.scn-card', { hasText: 'Málaga' })).toContainText('la permanencia');
  });

  test('los partidos de Copa del Rey se distinguen: escudo, color y banda de Copa', async ({ page }) => {
    await page.goto('/#/futbol');
    await page.getByTestId('mode-proximos').click();
    const cup = page.locator('.tv-screen[data-comp-kind="cup"]').first();
    await expect(cup).toBeVisible();
    await expect(cup.locator('.comp-badge')).toHaveAttribute('data-comp', 'esp.copa_del_rey');
    await expect(cup.locator('.comp-badge img')).toHaveAttribute('src', /leaguelogos\/soccer\/500-dark\/80\.png/);
    await expect(page.locator('.agenda-item[data-comp-kind="cup"]').first()).toBeVisible();
  });

  test('calendario: el mes con los partidos de cada día y su competición', async ({ page }) => {
    await page.goto('/#/calendario/futbol/2026-12');
    await expect(page.getByTestId('calendar-page')).toBeVisible();
    await page.locator('.cal-cell[data-day="2026-12-01"]').click();
    const day = page.getByTestId('cal-day');
    await expect(day).toContainText('1 de diciembre');
    await expect(day).toContainText('Antequera CF');
    await expect(day.locator('.comp-badge[data-comp="esp.copa_del_rey"]').first()).toBeVisible();
    await page.locator('.cal-comps .comp-chip[data-comp="esp.1"]').click();
    await expect(day).not.toContainText('Antequera CF');
    await page.getByTestId('cal-next').click();
    await expect(page).toHaveURL(/calendario\/futbol\/2027-01/);
  });

  test('mis equipos: elegir favoritos desde su escudo y verlos en el calendario', async ({ page }) => {
    await page.goto('/#/equipos/futbol');
    await page.getByTestId('teams-search').fill('barce');
    await page.getByRole('button', { name: 'Seguir a Barcelona' }).click();
    await expect(page.getByTestId('fav-strip')).toContainText('Barcelona');
    await page.reload();
    await expect(page.getByTestId('fav-strip')).toContainText('Barcelona');
    // Desde el menú, al calendario
    await page.getByTestId('menu-btn').click();
    await page.getByTestId('menu').getByRole('link', { name: /Calendario/ }).first().click();
    await expect(page.getByTestId('calendar-page')).toBeVisible();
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

test.describe('resúmenes oficiales en la app', () => {
  test.beforeEach(async ({ context }) => {
    await mockEspn(context);
    const png = readFileSync('public/icons/icon-192.png');
    // API de datos de YouTube simulada: canal oficial y una búsqueda con un vídeo que no es del partido.
    await context.route('https://www.googleapis.com/youtube/v3/**', (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.endsWith('/channels')) return route.fulfill({ json: { items: [{ id: 'UCnflcanaloficial' }] }, headers: { 'access-control-allow-origin': '*' } });
      expect(u.searchParams.get('channelId')).toBe('UCnflcanaloficial');
      expect(u.searchParams.get('videoEmbeddable')).toBe('true');
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          items: [
            { id: { videoId: 'abcDEF12345' }, snippet: { title: 'Raiders vs. Browns Game Highlights | NFL 2026 Season Week 12', publishedAt: '2026-11-30T06:00:00Z', channelTitle: 'NFL', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/abcDEF12345/mqdefault.jpg' } } } },
            { id: { videoId: 'zzzOTHER999' }, snippet: { title: 'Top 10 plays of the week', publishedAt: '2026-11-30T07:00:00Z', channelTitle: 'NFL', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/zzzOTHER999/mqdefault.jpg' } } } },
          ],
        },
      });
    });
    await context.route('https://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
    await context.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Reproductor</title><p>Reproductor oficial</p>' }));
  });

  test('sin clave se explica cómo verlos aquí', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('hero-cta').click();
    await expect(page.getByTestId('highlights')).toContainText('añade tu clave gratuita de YouTube');
  });

  test('con clave, el resumen del canal oficial se reproduce dentro de la app', async ({ page }) => {
    await page.goto('/#/catalogo/ajustes');
    await page.getByTestId('yt-key').fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Comprobar y guardar' }).click();
    await expect(page.getByTestId('yt-msg')).toContainText('Clave guardada');
    await page.goto('/');
    await page.getByTestId('hero-cta').click();
    const strip = page.getByTestId('highlights');
    await expect(strip.locator('.hl-card')).toHaveCount(1);
    await expect(strip).toContainText('Raiders vs. Browns Game Highlights');
    await expect(strip).not.toContainText('Top 10 plays');
    const frame = page.getByTestId('player-frame').locator('iframe');
    await expect(frame).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcDEF12345\?/);
    await expect(page.locator('.player-chin')).toContainText('Resumen oficial (@NFL)');
  });
});

test('si ESPN no responde, se usa la demo y se avisa', async ({ page, context }) => {
  await blockEspn(context);
  await page.goto('/');
  await expect(page.locator('.data-status')).toContainText('Sin datos en vivo, mostrando la demo');
  await expect(page.locator('.board-name').first()).toContainText('Patriots');
});
