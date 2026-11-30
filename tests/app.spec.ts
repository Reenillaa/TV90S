import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { blockEspn } from './espn';

// Estas pruebas usan la demo: sin datos en tiempo real.
test.beforeEach(async ({ context }) => {
  await blockEspn(context);
});

const FIXTURE = readFileSync('tests/fixtures/patriots-5-emisiones.json', 'utf8');

async function activeMatch(page: Page) {
  return page.locator('.tv[data-active="true"]').getAttribute('data-match');
}

test.describe('portada', () => {
  test('el primer partido se ve y se abre desde la primera pantalla', async ({ page }) => {
    await page.goto('/');
    const cta = page.getByTestId('hero-cta');
    await expect(cta).toBeInViewport();
    await expect(page.locator('.board-name').first()).toBeInViewport();
    await expect(page.locator('.board-name').first()).toContainText('Patriots');
    await cta.click();
    await expect(page.getByTestId('match-page')).toBeVisible();
    await expect(page.getByTestId('source-list').locator('li')).toHaveCount(5);
  });

  test('cambiar a Fútbol mantiene la portada y cambia de balón', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Fútbol' }).click();
    await expect(page).toHaveURL(/#\/futbol$/);
    await expect(page.locator('.board-name').first()).toContainText('Real Madrid');
    await expect(page.locator('img[src$="balls/futbol.svg"]')).toHaveAttribute('data-active', 'true');
  });
});

test.describe('galería', () => {
  test('escritorio: teclado, Enter abre y Volver devuelve el foco', async ({ page }, info) => {
    test.skip(info.project.name !== 'escritorio');
    await page.goto('/');
    await expect(page.getByTestId('hero-cta')).toBeVisible();
    // Tabular hasta la galería
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.classList.contains('tv'))) break;
    }
    await expect(page.locator('.tv:focus')).toHaveCount(1);
    const first = await activeMatch(page);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => activeMatch(page)).not.toBe(first);
    const chosen = await activeMatch(page);
    await expect(page.locator('.tv:focus')).toHaveAttribute('data-match', chosen!);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('match-page')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/partido/${chosen}$`));
    await page.getByTestId('back').click();
    await expect(page.locator('.tv:focus')).toHaveAttribute('data-match', chosen!);
    await expect(page.locator('.tv[data-active="true"]')).toHaveAttribute('data-match', chosen!);
  });

  test('móvil: el deslizamiento cambia de partido sin bloquear el scroll vertical y tocar abre', async ({ page }, info) => {
    test.skip(info.project.name !== 'movil');
    await page.goto('/');
    const track = page.getByTestId('tv-track');
    await track.scrollIntoViewIfNeeded();
    const box = (await track.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    // Arrastre táctil real (touchStart → touchMove → touchEnd), como un dedo.
    const drag = async (dx: number, dy: number) => {
      const x0 = Math.round(box.x + box.width * 0.7);
      const yy = Math.round(box.y + 140);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: yy }] });
      for (let i = 1; i <= 12; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * i) / 12, y: yy + (dy * i) / 12 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const y0 = await page.evaluate(() => scrollY);
    const first = await activeMatch(page);
    await drag(-200, 0);
    await expect.poll(() => activeMatch(page)).not.toBe(first);
    expect(Math.abs((await page.evaluate(() => scrollY)) - y0)).toBeLessThan(4);
    // Arrastre vertical sobre la galería: la página sigue desplazándose
    await drag(0, -250);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 100);
    const chosen = await activeMatch(page);
    await page.locator('.tv[data-active="true"]').tap();
    await expect(page).toHaveURL(new RegExp(`#/partido/${chosen}$`));
  });

  test('la agenda abre la misma ficha', async ({ page }) => {
    await page.goto('/');
    // Chiefs–Ravens empieza 2,5 h después de abrir la demo: está en «Hoy» o en «Próximos» según la hora.
    await page.locator('.agenda-open', { hasText: 'Kansas City Chiefs' }).click();
    await expect(page.getByTestId('match-page')).toBeVisible();
    await expect(page).toHaveURL(/#\/partido\/demo-nfl-kc-bal$/);
    await expect(page.locator('.match-title')).toContainText('Chiefs');
  });
});

test.describe('reproducción', () => {
  test('si falla una fuente se puede probar otra y la reproducción se confirma con el evento del reproductor', async ({ page }) => {
    await page.goto('/#/partido/demo-nfl-ne-buf');
    await page.locator('.source-btn', { hasText: 'Canal Caído' }).click();
    const err = page.getByTestId('player-error');
    await expect(err).toBeVisible();
    await expect(err).toContainText('HTTP 404');
    await expect(page.locator('.source-btn', { hasText: 'Canal Caído' })).toContainText('Error de red');
    await expect(page).toHaveURL(/#\/partido\/demo-nfl-ne-buf$/);
    await err.getByRole('button', { name: 'Probar otra fuente' }).click();
    await expect(page.locator('.source-btn[aria-pressed="true"]')).not.toContainText('Canal Caído');
    // Vuelve a la señal WebM y la reproduce
    await page.locator('.source-btn', { hasText: 'Tele90 Señal de prueba' }).click();
    const video = page.getByTestId('video');
    await expect(page.locator('.player-chin .state')).toContainText('Lista para reproducir');
    await video.evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      return v.play();
    });
    await expect(page.locator('.player-chin .state')).toContainText('Reproducción confirmada');
  });

  test('la fuente HLS se reproduce y se confirma', async ({ page }) => {
    await page.goto('/#/partido/demo-nfl-ne-buf');
    await page.locator('.source-btn', { hasText: 'HLS' }).click();
    await expect(page.locator('.player-chin .state')).toContainText('Lista para reproducir');
    await page.getByTestId('video').evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      return v.play();
    });
    await expect(page.locator('.player-chin .state')).toContainText('Reproducción confirmada');
  });

  test('tus enlaces: alta rápida, tipo deducido, persistencia y borrado', async ({ page }) => {
    await page.goto('/#/partido/demo-nfl-kc-bal');
    const mine = page.locator('.source-group[data-mine]');
    await expect(mine).toContainText('Aún no has añadido enlaces');
    await page.getByTestId('quick-link').fill('https://www.example.org/partidos/kc-bal');
    await expect(page.locator('.quick-preview')).toContainText('Página externa');
    await page.getByRole('button', { name: 'Añadir enlace' }).click();
    await expect(mine.locator('.source-item')).toHaveCount(1);
    await expect(mine).toContainText('Example');
    await expect(mine).toContainText('example.org');
    await page.reload();
    await expect(page.locator('.source-group[data-mine] .source-item')).toHaveCount(1);
    await page.getByRole('button', { name: 'Quitar Example' }).click();
    await expect(page.locator('.source-group[data-mine] .source-item')).toHaveCount(0);
    // Un vídeo directo se detecta por la extensión
    await page.getByTestId('quick-link').fill('https://cdn.example.org/clip.m3u8');
    await expect(page.locator('.quick-preview')).toContainText('Vídeo directo');
    await page.getByTestId('quick-link').fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Añadir enlace' }).click();
    await expect(page.locator('.match-page')).toContainText('Esquema no permitido');
  });

  test('las páginas externas muestran el dominio y piden un clic explícito', async ({ page }) => {
    await page.goto('/#/partido/demo-nfl-ne-buf');
    await page.locator('.source-btn', { hasText: 'DAZN' }).click();
    const panel = page.getByTestId('external-panel');
    await expect(panel).toContainText('dazn.com');
    const link = panel.getByRole('link', { name: 'Abrir proveedor' });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  });
});

test.describe('importación', () => {
  test('cinco emisiones del mismo partido forman una ficha con cinco fuentes y reimportar es idempotente', async ({ page }) => {
    await page.goto('/#/catalogo/importar');
    await page.getByTestId('import-text').fill(FIXTURE);
    await page.getByRole('button', { name: 'Importar texto' }).click();
    await expect(page.getByTestId('import-report')).toContainText('5 emisiones nuevas');
    await page.getByRole('button', { name: 'Importar texto' }).click();
    await expect(page.getByTestId('import-report')).toContainText('Sin cambios');
    await page.goto('/#/');
    await page.getByTestId('agenda-upcoming').locator('.agenda-open', { hasText: 'New York Jets' }).click();
    await expect(page.getByTestId('source-list').locator('li')).toHaveCount(5);
    await expect(page.locator('.sources h2')).toContainText('5');
    // Persiste en IndexedDB
    await page.reload();
    await expect(page.getByTestId('source-list').locator('li')).toHaveCount(5);
  });

  test('rechaza esquemas ejecutables y trata el texto como texto', async ({ page }) => {
    await page.goto('/#/catalogo/importar');
    const bad = {
      schema: 'tele90.catalog',
      version: 1,
      entries: [
        { sport: 'nfl', home: '<img src=x onerror=alert(1)>', away: 'Bills', start: '2026-12-20T18:00:00Z', sources: [{ kind: 'external', provider: 'X', url: 'javascript:alert(1)' }] },
      ],
    };
    await page.getByTestId('import-text').fill(JSON.stringify(bad));
    await page.getByRole('button', { name: 'Importar texto' }).click();
    await expect(page.getByTestId('import-report')).toContainText('Esquema no permitido');
    await page.goto('/#/catalogo/mis');
    await expect(page.getByTestId('my-entries')).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('img[src="x"]').count()).toBe(0);
  });

  test('feed: fuentes de otros dominios quedan pendientes y las dudas se pueden unir', async ({ page }) => {
    await page.goto('/#/catalogo/feeds');
    await page.getByTestId('feed-example').click();
    await expect(page.getByTestId('import-report')).toContainText('Fuentes pendientes');
    await page.getByRole('link', { name: /Fuentes pendientes/ }).click();
    const pending = page.getByTestId('pending-list').locator('li');
    await expect(pending).toHaveCount(4);
    await expect(pending.first()).toContainText('nfl.com');
    await expect(pending.first()).toContainText('Procedencia');
    await pending.first().getByRole('button', { name: 'Aprobar' }).click();
    await expect(pending).toHaveCount(3);

    await page.getByRole('link', { name: /Duplicados/ }).click();
    const doubt = page.getByTestId('doubt-list').locator('> li', { hasText: 'Dolphins' });
    await expect(doubt).toHaveCount(1);
    await doubt.getByRole('button', { name: 'Unir en una ficha' }).click();
    await expect(page.getByTestId('doubt-list').locator('> li', { hasText: 'Dolphins' })).toHaveCount(0);

    // La corrección y el alias aprendido se aplican al reimportar
    await page.getByRole('link', { name: 'Feeds' }).click();
    await page.getByTestId('feed-example').click();
    await expect(page.getByTestId('import-report')).toContainText('Sin cambios');
    await page.getByRole('link', { name: /Duplicados/ }).click();
    await expect(page.getByTestId('doubt-list').locator('> li', { hasText: 'Dolphins' })).toHaveCount(0);
  });

  test('mis fuentes: pegar varios enlaces y que cada uno vaya a su partido', async ({ page }) => {
    await page.goto('/#/catalogo');
    await expect(page.getByRole('heading', { name: 'Mis fuentes' })).toBeVisible();
    await page.getByTestId('hub-text').fill(
      [
        'Chiefs vs Ravens https://www.example.org/ver/partido-1',
        'https://otraweb.example.net/nfl/new-england-patriots-buffalo-bills',
        'https://www.youtube.com/watch?v=aqz-KE-bpKQ real madrid barcelona resumen',
        'https://sinpistas.example.com/directo',
        'javascript:alert(1)',
        'Hora: 20:00, sin enlace',
      ].join('\n'),
    );
    await page.getByTestId('hub-analyze').click();
    const rows = page.getByTestId('hub-list').locator('.hub-row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toHaveAttribute('data-confidence', 'seguro');
    await expect(rows.nth(0).getByTestId('hub-match')).toHaveValue('demo-nfl-kc-bal');
    await expect(rows.nth(1).getByTestId('hub-match')).toHaveValue('demo-nfl-ne-buf');
    await expect(rows.nth(2).getByTestId('hub-match')).toHaveValue('demo-fut-rma-fcb');
    await expect(rows.nth(2).getByLabel('Tipo')).toHaveValue('embed');
    await expect(rows.nth(3)).toHaveAttribute('data-confidence', 'ninguno');
    await expect(rows.nth(3).locator('input[type=checkbox]')).not.toBeChecked();
    await expect(rows.nth(4)).toContainText('Esquema no permitido');
    // Nombre propio para esa web: se recordará
    await rows.nth(0).getByLabel('Nombre').fill('Mi web');
    await page.getByTestId('hub-save').click();
    await expect(page.getByTestId('hub-done')).toContainText('3 enlaces añadidos');
    await page.getByTestId('hub-done').getByRole('link', { name: /Kansas City Chiefs/ }).click();
    await expect(page.locator('.source-group[data-mine]')).toContainText('Mi web');
    // La web recordada aplica su nombre a un enlace nuevo
    await page.goto('/#/catalogo/fuentes');
    await expect(page.locator('.panel', { hasText: 'Webs recordadas' })).toContainText('example.org');
    await page.getByTestId('hub-text').fill('Eagles - Cowboys https://www.example.org/otro');
    await page.getByTestId('hub-analyze').click();
    await expect(page.getByTestId('hub-list').locator('.hub-row').first().getByLabel('Nombre')).toHaveValue('Mi web');
    await expect(page.getByTestId('hub-list').locator('.hub-row').first().getByTestId('hub-match')).toHaveValue('demo-nfl-phi-dal');
  });

  test('alta manual con una página externa de terceros', async ({ page }) => {
    await page.goto('/#/catalogo/nuevo');
    const form = page.getByTestId('new-match-form');
    await form.locator('select[name=sport]').selectOption('futbol');
    await form.locator('input[name=home]').fill('Getafe');
    await form.locator('input[name=away]').fill('Osasuna');
    await form.locator('#nuevo-0-provider').fill('NTV');
    await form.locator('#nuevo-0-url').fill('https://ntv.st/matches/raptor');
    await expect(form.locator('.hint').first()).toContainText('ntv.st');
    await form.getByRole('button', { name: 'Guardar partido' }).click();
    await expect(page.getByTestId('import-report')).toContainText('1 emisión nueva');
  });
});

test.describe('PWA', () => {
  test('la agenda guardada abre sin conexión e indica su fecha', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'escritorio');
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Espera a que la agenda esté guardada en IndexedDB
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise<boolean>((res) => {
              const req = indexedDB.open('tele90');
              req.onsuccess = () => {
                const get = req.result.transaction('kv').objectStore('kv').get('snapshot');
                get.onsuccess = () => res(!!get.result);
                get.onerror = () => res(false);
              };
              req.onerror = () => res(false);
            }),
        ),
      )
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.offline-bar')).toContainText(/Agenda guardada el \d+ de \w+/);
    await expect(page.getByTestId('agenda-live').locator('.agenda-open').first()).toBeVisible();
    await page.getByTestId('agenda-live').locator('.agenda-open').first().click();
    await expect(page.getByTestId('player-frame')).toContainText('Sin conexión');
    await context.setOffline(false);
  });

  for (const [label, origin, base] of [
    ['raíz de subdominio', 'http://localhost:4173', '/'],
    ['carpeta de GitHub Pages', 'http://localhost:4174', '/TV90S/'],
  ] as const) {
    test(`rutas de recursos correctas en ${label}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'escritorio');
      const failed: string[] = [];
      page.on('response', (r) => {
        // Solo recursos propios: escudos y APIs de terceros no dependen de la ruta base.
        if (r.status() >= 400 && r.url().startsWith(origin) && !r.url().includes('senal-perdida')) failed.push(`${r.status()} ${r.url()}`);
      });
      await page.goto(origin + base);
      await expect(page.getByTestId('hero-cta')).toBeVisible();
      const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
      expect(new URL(scope).pathname).toBe(base);
      const checks = await page.evaluate(async () => {
        const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!;
        const res = await fetch(link.href);
        const manifest = await res.json();
        const icons = await Promise.all(manifest.icons.map((i: { src: string }) => fetch(new URL(i.src, link.href)).then((r) => `${r.status} ${i.src}`)));
        const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
        return { manifest: res.status, start: new URL(manifest.start_url, link.href).pathname, icons, fonts };
      });
      expect(checks.manifest).toBe(200);
      expect(checks.start).toBe(base);
      for (const i of checks.icons) expect(i).toMatch(/^200 /);
      expect(checks.fonts.join(',')).toMatch(/Big Shoulders Display/);
      // Refrescar una ficha funciona gracias a la navegación con hash
      await page.goto(`${origin}${base}#/partido/demo-fut-rma-fcb`);
      await page.reload();
      await expect(page.getByTestId('match-page')).toBeVisible();
      await expect(page.locator('.match-title')).toContainText('Real Madrid');
      expect(failed).toEqual([]);
    });
  }
});
